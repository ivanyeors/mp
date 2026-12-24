import { NextResponse } from "next/server";
import { invalidateTag } from "@/lib/cache/invalidate";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { supabaseAdmin } from "@/lib/supabase/server";
import {
  APPOINTMENT_SETTING_KEYS,
  HOME_VISIT_BOUNDS,
  MAX_SLOT_CAPACITY,
  appointmentSettingsToStored,
  availabilityFromLegacy,
  normalizeAvailability,
  normalizeSectors,
  parseAppointmentSettings,
  validateAvailability,
  withDerivedHours,
  type WeeklyAvailability,
} from "@/lib/appointments/settings";
import { getAppointmentSettings } from "@/lib/appointments/settings-store";
import { isSgPostalSector } from "@/lib/appointments/home-visit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const homeVisitNumber = (field: keyof typeof HOME_VISIT_BOUNDS) =>
  z.number().int().min(HOME_VISIT_BOUNDS[field].min).max(HOME_VISIT_BOUNDS[field].max).optional();

const PutSchema = z.object({
  whatsappEnabled: z.boolean().optional(),
  venue: z.string().min(1).max(500).optional(),
  durationMinutes: z.number().int().min(15).max(240).optional(),
  slotCapacity: z.number().int().min(1).max(MAX_SLOT_CAPACITY).optional(),
  openHour: z.number().int().min(0).max(23).optional(),
  closeHour: z.number().int().min(0).max(23).optional(),
  bookableDays: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional(),
  customisationBookingUrl: z.string().url().optional(),
  readjustmentBookingUrl: z.string().url().optional(),
  customisationSummaryMatch: z.string().min(1).max(200).optional(),
  readjustmentSummaryMatch: z.string().min(1).max(200).optional(),
  slotLookaheadDays: z.number().int().min(1).max(60).optional(),
  slotOfferCount: z.number().int().min(1).max(10).optional(),
  blockedRanges: z
    .array(
      z
        .object({
          start: z.string().min(1),
          end: z.string().min(1),
        })
        .refine(
          (r) => Date.parse(r.start) < Date.parse(r.end),
          "start must be before end",
        ),
    )
    .max(200)
    .optional(),
  showCancelled: z.boolean().optional(),
  homeVisitsEnabled: z.boolean().optional(),
  homeVisitMinutes: homeVisitNumber("homeVisitMinutes"),
  homeVisitExtraPersonMinutes: homeVisitNumber("homeVisitExtraPersonMinutes"),
  homeVisitTravelMinutes: homeVisitNumber("homeVisitTravelMinutes"),
  homeVisitLeadDays: homeVisitNumber("homeVisitLeadDays"),
  homeVisitSeats: homeVisitNumber("homeVisitSeats"),
  homeVisitsPerDay: homeVisitNumber("homeVisitsPerDay"),
  homeVisitExcludedSectors: z
    .array(z.string().refine(isSgPostalSector, "not a Singapore postal sector"))
    .max(100)
    .transform(normalizeSectors)
    .optional(),
  availability: z
    .array(
      z.array(z.object({ start: z.string().max(5), end: z.string().max(5) })).max(8),
    )
    .length(7)
    .optional(),
});

export async function GET() {
  const denied = await requireAdmin("appointments");
  if (denied) return denied;

  try {
    return NextResponse.json({ ok: true, settings: await getAppointmentSettings() });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 },
    );
  }
}

export async function PUT(req: Request) {
  const denied = await requireAdmin("appointments-edit");
  if (denied) return denied;

  const body = await req.json().catch(() => null);
  const parsed = PutSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const admin = supabaseAdmin();
  const { data, error: readError } = await admin
    .from("site_settings")
    .select("key, value")
    .in("key", [...APPOINTMENT_SETTING_KEYS]);
  if (readError) return NextResponse.json({ error: readError.message }, { status: 500 });
  const stored: Record<string, string> = {};
  for (const row of data ?? []) stored[row.key] = row.value;

  const current = parseAppointmentSettings(stored);
  const input = parsed.data;
  const merged = {
    ...current,
    ...Object.fromEntries(
      Object.entries({
        whatsappEnabled: input.whatsappEnabled,
        venue: input.venue,
        durationMinutes: input.durationMinutes,
        slotCapacity: input.slotCapacity,
        openHour: input.openHour,
        closeHour: input.closeHour,
        bookableDays: input.bookableDays,
        customisationBookingUrl: input.customisationBookingUrl,
        readjustmentBookingUrl: input.readjustmentBookingUrl,
        customisationSummaryMatch: input.customisationSummaryMatch,
        readjustmentSummaryMatch: input.readjustmentSummaryMatch,
        slotLookaheadDays: input.slotLookaheadDays,
        slotOfferCount: input.slotOfferCount,
        blockedRanges: input.blockedRanges,
        showCancelled: input.showCancelled,
        homeVisitsEnabled: input.homeVisitsEnabled,
        homeVisitMinutes: input.homeVisitMinutes,
        homeVisitExtraPersonMinutes: input.homeVisitExtraPersonMinutes,
        homeVisitTravelMinutes: input.homeVisitTravelMinutes,
        homeVisitLeadDays: input.homeVisitLeadDays,
        homeVisitSeats: input.homeVisitSeats,
        homeVisitsPerDay: input.homeVisitsPerDay,
        homeVisitExcludedSectors: input.homeVisitExcludedSectors,
      }).filter(([, v]) => v !== undefined),
    ),
  };

  const changesSeats = input.homeVisitSeats !== undefined || input.slotCapacity !== undefined;
  if (changesSeats && merged.homeVisitSeats > merged.slotCapacity) {
    return NextResponse.json(
      {
        error: `Team members on a home visit (${merged.homeVisitSeats}) can't be more than People per time slot (${merged.slotCapacity}). No home visit could be booked.`,
      },
      { status: 400 },
    );
  }

  let availability: WeeklyAvailability;
  if (input.availability) {
    const problem = validateAvailability(input.availability);
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });
    availability = normalizeAvailability(input.availability as WeeklyAvailability);
  } else if (
    input.openHour !== undefined ||
    input.closeHour !== undefined ||
    input.bookableDays !== undefined
  ) {
    if (merged.openHour > merged.closeHour) {
      return NextResponse.json(
        { error: "openHour must be <= closeHour (last bookable start)" },
        { status: 400 },
      );
    }
    availability = availabilityFromLegacy(merged);
  } else {
    availability = current.availability;
  }
  const next = withDerivedHours({ ...merged, availability });

  const rows = Object.entries(appointmentSettingsToStored(next)).map(([key, value]) => ({
    key,
    value,
    updated_at: new Date().toISOString(),
  }));

  const { error } = await admin.from("site_settings").upsert(rows, { onConflict: "key" });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  invalidateTag("site-settings");
  return NextResponse.json({ ok: true, settings: next });
}
