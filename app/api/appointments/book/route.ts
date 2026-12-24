import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { bookCalendarSlot, hasRoomFor, hasRoomForHomeVisit } from "@/lib/appointments/book-slot";
import { homeAddressSchema } from "@/lib/appointments/home-address";
import { openHomeVisitCheckout } from "@/lib/appointments/home-visit-payment";
import { resolvePaymentUi } from "@/lib/stripe/payment-ui";
import { homeVisitAreaCheck, homeVisitSpanMinutes, parseSgPostalCode } from "@/lib/appointments/home-visit";
import { LANGUAGE_PREFERENCES, languagePreferenceNotes } from "@/lib/appointments/language";
import { normalizePhone } from "@/lib/appointments/phone";
import {
  MAX_PARTY_SIZE,
  isOfferableHomeVisitSlot,
  isOfferableSlot,
  partySpanMs,
} from "@/lib/appointments/slots";
import {
  APPOINTMENT_SETTING_KEYS,
  parseAppointmentSettings,
  type AppointmentSettings,
} from "@/lib/appointments/settings";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/lib/i18n/locales";
import { getLocation } from "@/lib/locations";
import { recordBoxConsentByEmail } from "@/lib/marketing-consent/consent";
import { clientIp, tooManyRequests } from "@/lib/rate-limit";
import { readHomeVisitPrice } from "@/lib/pricing/service-prices";
import { getPublicOrigin } from "@/lib/site-url";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const guestFields = {
  start_iso: z.string().min(1),
  party_size: z.number().int().min(1).max(MAX_PARTY_SIZE).default(1),
  guest_name: z.string().min(1).max(200),
  phone: z.string().min(1),
  email: z.string().email(),
  appointment_type: z.enum(["customisation", "readjustment"]).default("customisation"),
  language_preference: z.enum(LANGUAGE_PREFERENCES).default("none"),
  marketing_email: z.boolean().optional(),
  payment_ui: z.enum(["elements", "hosted"]).optional(),
  locale: z.string().max(10).optional(),
};

const StudioSchema = z.object({
  ...guestFields,
  visit: z.literal("studio").default("studio"),
  location_id: z.string().min(1),
});

const HomeSchema = z.object({
  ...guestFields,
  visit: z.literal("home"),
  home_address: homeAddressSchema,
});

type BookBody = z.infer<typeof StudioSchema> | z.infer<typeof HomeSchema>;

function parseBody(raw: unknown): BookBody {
  const home = typeof raw === "object" && raw !== null && "visit" in raw && raw.visit === "home";
  return home ? HomeSchema.parse(raw) : StudioSchema.parse(raw);
}

async function studioPlace(id: string): Promise<{ location: { id: string; address: string } } | Response> {
  const location = await getLocation(id);
  if (!location) return NextResponse.json({ error: "Unknown location" }, { status: 404 });
  if (!location.address) {
    return NextResponse.json({ error: "Location has no address" }, { status: 400 });
  }
  if (!location.bookable) {
    return NextResponse.json(
      { error: "This location is not taking bookings right now", code: "location_closed" },
      { status: 409 },
    );
  }
  return { location: { id: location.id, address: location.address } };
}

function homeVisitRefusal(postalCode: string, settings: AppointmentSettings): Response | null {
  if (!settings.homeVisitsEnabled) {
    return NextResponse.json(
      { error: "Home visits are not taking bookings right now", code: "home_visits_disabled" },
      { status: 409 },
    );
  }
  if (homeVisitAreaCheck(postalCode, settings) !== "ok") {
    return NextResponse.json(
      { error: "We don't do home visits at this postal code yet", code: "postal_outside" },
      { status: 409 },
    );
  }
  return null;
}

const HOME_VISIT_TRIES_PER_DAY = 6;

export async function POST(req: Request) {
  let parsed: BookBody;
  try {
    parsed = parseBody(await req.json());
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Invalid body" },
      { status: 400 },
    );
  }

  if (parsed.appointment_type === "readjustment") {
    return NextResponse.json(
      { error: "Sign in to book a re-adjustment", code: "readjustment_requires_sign_in" },
      { status: 400 },
    );
  }

  const startMs = Date.parse(parsed.start_iso);
  if (!Number.isFinite(startMs)) {
    return NextResponse.json({ error: "Invalid start_iso" }, { status: 400 });
  }
  const phone = normalizePhone(parsed.phone);
  if (!phone) return NextResponse.json({ error: "Invalid phone" }, { status: 400 });

  if (parsed.visit === "home" && !parseSgPostalCode(parsed.home_address.postalCode)) {
    return NextResponse.json(
      { error: "Enter a valid 6-digit Singapore postal code", code: "postal_invalid" },
      { status: 400 },
    );
  }

  const perDay = parsed.visit === "home" ? HOME_VISIT_TRIES_PER_DAY : 3;
  const limited = await tooManyRequests(
    [
      { bucket: "booking-ip", key: clientIp(req), windowMs: 60 * 60_000, max: 10 },
      { bucket: "booking-email", key: parsed.email.trim().toLowerCase(), windowMs: 24 * 60 * 60_000, max: perDay },
      { bucket: "booking-phone", key: phone, windowMs: 24 * 60 * 60_000, max: perDay },
    ],
    "Too many bookings. Please contact us if you need another appointment.",
  );
  if (limited) return limited;

  const admin = supabaseAdmin();
  const place =
    parsed.visit === "home" ? { homeAddress: parsed.home_address } : await studioPlace(parsed.location_id);
  if (place instanceof Response) return place;
  const homeVisitPrice = parsed.visit === "home" ? await readHomeVisitPrice(admin) : null;
  if (parsed.visit === "home" && !homeVisitPrice) {
    return NextResponse.json(
      { error: "We couldn't check the home visit fee. Please try again in a moment.", code: "fee_unread" },
      { status: 503 },
    );
  }

  const { data, error } = await admin
    .from("site_settings")
    .select("key, value")
    .in("key", [...APPOINTMENT_SETTING_KEYS]);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const stored: Record<string, string> = {};
  for (const row of data ?? []) stored[row.key] = row.value;
  const settings = parseAppointmentSettings(stored);
  if (parsed.visit === "home") {
    const refused = homeVisitRefusal(parsed.home_address.postalCode, settings);
    if (refused) return refused;
  }
  const party = parsed.party_size;
  const startIso = new Date(startMs).toISOString();
  const spanMs =
    parsed.visit === "home" ? homeVisitSpanMinutes(party, settings) * 60_000 : partySpanMs(party, settings);
  const endIso = new Date(startMs + spanMs).toISOString();
  const offerable = parsed.visit === "home" ? isOfferableHomeVisitSlot : isOfferableSlot;
  if (!offerable(startIso, endIso, settings, new Date(), party)) {
    return NextResponse.json({ error: "That time is not a bookable slot", code: "slot_unavailable" }, { status: 400 });
  }

  try {
    // ponytail: last-writer-wins re-check — no per-slot lock. Two submits racing
    // the last free seats of a slot can both pass the seat count and overbook it;
    // acceptable for low booking volume. Add a per-slot advisory lock if contention shows up.
    // A re-adjustment slot a customer is paying for (ADR 0024) takes a seat.
    const roomFor = parsed.visit === "home" ? hasRoomForHomeVisit : hasRoomFor;
    if (!(await roomFor(startIso, party, settings))) {
      return NextResponse.json({ error: "Slot no longer available" }, { status: 409 });
    }

    if (parsed.visit === "home" && homeVisitPrice && homeVisitPrice.msrp > 0) {
      const checkout = await openHomeVisitCheckout(admin, {
        origin: getPublicOrigin(req),
        locale: parsed.locale && isSupportedLocale(parsed.locale) ? parsed.locale : DEFAULT_LOCALE,
        startIso,
        endIso,
        partySize: party,
        guestName: parsed.guest_name,
        phone,
        email: parsed.email,
        homeAddress: parsed.home_address,
        price: homeVisitPrice,
        settings,
        notes: languagePreferenceNotes(parsed.language_preference),
        paymentUi: resolvePaymentUi(parsed.payment_ui),
        marketingEmail: parsed.marketing_email === true,
      });
      if (!checkout.ok) {
        return NextResponse.json(
          { error: checkout.error, ...(checkout.code ? { code: checkout.code } : {}) },
          { status: checkout.status },
        );
      }
      return NextResponse.json({
        ok: true,
        ...(checkout.clientSecret
          ? {
              pay: {
                clientSecret: checkout.clientSecret,
                orderId: checkout.orderId,
                paySeconds: Math.max(0, Math.round((Date.parse(checkout.payBy) - Date.now()) / 1000)),
              },
            }
          : { checkoutUrl: checkout.url }),
        startIso,
        endIso,
        partySize: party,
      });
    }

    const { eventId, contact } = await bookCalendarSlot({
      startIso,
      endIso,
      ...place,
      guestName: parsed.guest_name,
      phone,
      email: parsed.email,
      appointmentType: parsed.appointment_type,
      settings,
      notes: languagePreferenceNotes(parsed.language_preference),
      partySize: party,
    });

    await recordBoxConsentByEmail(admin, parsed.email, parsed.marketing_email === true, "appointment");

    return NextResponse.json({ ok: true, eventId, contact, startIso, endIso, partySize: party });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Booking failed" },
      { status: 502 },
    );
  }
}
