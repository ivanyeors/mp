import { createEvent, listOccupancy } from "@/lib/appointments/calendar";
import { syncGuestContact, type ContactSyncResult } from "@/lib/appointments/contacts";
import { formatDateSgt, formatTimeSgt } from "@/lib/appointments/format";
import {
  HOME_VISIT_AWAITING_PREFIX,
  HOME_VISIT_VENUE,
  formatHomeAddress,
  homeVisitNotes,
  reminderTypeLabel,
  type HomeAddress,
} from "@/lib/appointments/home-visit";
import { isPhoneAllowed } from "@/lib/appointments/phone";
import { upsertPendingReminder } from "@/lib/appointments/reminders-db";
import { sendDayBeforeReminder, sendMorningOfReminder } from "@/lib/appointments/remind";
import type { AppointmentSettings } from "@/lib/appointments/settings";
import { getAppointmentSettings } from "@/lib/appointments/settings-store";
import {
  homeVisitFits,
  homeVisitWithTravel,
  partyFits,
  partySpanMs,
  sgtDayBounds,
  type BookedHomeVisit,
  type Occupancy,
} from "@/lib/appointments/slots";
import { missedReminder } from "@/lib/appointments/state";
import { resolveAppointmentType } from "@/lib/appointments/type";
import { sendTemplateMessage } from "@/lib/appointments/whatsapp";
import type { ApptType } from "@/lib/appointments/appt-type";
import { getSiteOrigin } from "@/lib/site-url";
import { supabaseAdmin } from "@/lib/supabase/server";

export type SlotInterval = { startMs: number; endMs: number };

export async function liveSlotHolds(fromIso: string, toIso: string, excludeBookingId?: string): Promise<SlotInterval[]> {
  let q = supabaseAdmin()
    .from("readjustment_bookings")
    .select("id, start_at, end_at")
    .eq("status", "awaiting_payment")
    .gt("hold_expires_at", new Date().toISOString())
    .lt("start_at", toIso)
    .gt("end_at", fromIso);
  if (excludeBookingId) q = q.neq("id", excludeBookingId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    startMs: Date.parse(r.start_at as string),
    endMs: Date.parse(r.end_at as string),
  }));
}

export type OccupancyOptions = { excludeBookingId?: string; excludeEventId?: string };

export async function loadOccupancy(
  fromIso: string,
  toIso: string,
  settings: AppointmentSettings,
  opts: OccupancyOptions = {},
): Promise<Occupancy> {
  const [calendar, holds] = await Promise.all([
    listOccupancy(fromIso, toIso, settings, { excludeEventId: opts.excludeEventId }),
    liveSlotHolds(fromIso, toIso, opts.excludeBookingId),
  ]);
  return { ...calendar, seats: [...calendar.seats, ...holds.map((h) => ({ ...h, party: 1 }))] };
}

export async function hasRoomFor(
  startIso: string,
  party: number,
  settings: AppointmentSettings,
  opts: OccupancyOptions = {},
): Promise<boolean> {
  const startMs = Date.parse(startIso);
  const endIso = new Date(startMs + partySpanMs(party, settings)).toISOString();
  const occ = await loadOccupancy(new Date(startMs).toISOString(), endIso, settings, opts);
  return partyFits(occ, settings, startMs, party);
}

export async function hasRoomForHomeVisit(
  startIso: string,
  party: number,
  settings: AppointmentSettings,
  { moving, ...opts }: OccupancyOptions & { moving?: BookedHomeVisit } = {},
): Promise<boolean> {
  const startMs = Date.parse(startIso);
  const trip = homeVisitWithTravel(startMs, party, settings, moving);
  const slotMs = Math.max(1, settings.durationMinutes) * 60_000;
  const day = sgtDayBounds(startMs);
  const occ = await loadOccupancy(
    new Date(Math.min(trip.startMs - slotMs, day.startMs)).toISOString(),
    new Date(Math.max(trip.endMs + slotMs, day.endMs)).toISOString(),
    settings,
    opts,
  );
  return homeVisitFits(occ, settings, startMs, party, moving);
}

export async function isSlotFree(
  startIso: string,
  endIso: string,
  opts?: { excludeBookingId?: string },
): Promise<boolean> {
  const settings = await getAppointmentSettings();
  const occ = await loadOccupancy(startIso, endIso, settings, opts);
  const slotMs = Math.max(1, settings.durationMinutes) * 60_000;
  for (let t = Date.parse(startIso); t < Date.parse(endIso); t += slotMs) {
    if (!partyFits(occ, settings, t, 1)) return false;
  }
  return true;
}

type StudioPlace = { location: { id: string; address: string }; homeAddress?: undefined };

type HomePlace = { homeAddress: HomeAddress; location?: undefined };

export type BookSlotInput = (StudioPlace | HomePlace) & {
  startIso: string;
  endIso: string;
  guestName: string;
  phone: string;
  email: string;
  appointmentType: ApptType;
  settings: AppointmentSettings;
  notes?: string[];
  readjustmentBookingId?: string;
  partySize?: number;
  onEventCreated?: (eventId: string) => Promise<void>;
};

export type BookSlotResult = { eventId: string; contact: ContactSyncResult | "failed" };

const typeLabelOf = (type: ApptType, settings: AppointmentSettings) =>
  type === "readjustment" ? settings.readjustmentSummaryMatch : settings.customisationSummaryMatch;

const changeLine = () => `Change your booking: ${getSiteOrigin()}/account/bookings`;

export function homeVisitSummary(guestName: string, settings: AppointmentSettings): string {
  return `${guestName} - ${typeLabelOf("customisation", settings)} (Home visit)`;
}

export async function bookCalendarSlot(input: BookSlotInput): Promise<BookSlotResult> {
  const typeLabel = typeLabelOf(input.appointmentType, input.settings);
  const place = input.homeAddress
    ? {
        address: formatHomeAddress(input.homeAddress),
        venue: HOME_VISIT_VENUE,
        notes: homeVisitNotes(input.homeAddress),
      }
    : { address: input.location.address, venue: input.location.address, notes: [] };
  const summary = input.homeAddress
    ? homeVisitSummary(input.guestName, input.settings)
    : `${input.guestName} - ${typeLabel}`;

  const eventId = await createEvent({
    startIso: input.startIso,
    endIso: input.endIso,
    summary,
    locationAddress: place.address,
    locationId: input.location?.id,
    visit: input.homeAddress ? "home" : "studio",
    guestName: input.guestName,
    phone: input.phone,
    email: input.email,
    notes: [...place.notes, ...(input.notes ?? []), "", changeLine()],
    readjustmentBookingId: input.readjustmentBookingId,
    partySize: input.partySize,
  });
  await input.onEventCreated?.(eventId);

  const contact = await announceBooking({
    eventId,
    startIso: input.startIso,
    guestName: input.guestName,
    phone: input.phone,
    email: input.email,
    appointmentType: input.appointmentType,
    settings: input.settings,
    summary,
    visit: input.homeAddress ? "home" : "studio",
    venue: place.venue,
  });
  return { eventId, contact };
}

export type HomeVisitHoldInput = {
  startIso: string;
  endIso: string;
  homeAddress: HomeAddress;
  guestName: string;
  phone: string;
  email: string;
  settings: AppointmentSettings;
  notes?: string[];
  partySize: number;
  fee: number;
  order: { id: string; number: string };
  payBy: string;
};

export async function holdHomeVisitSlot(input: HomeVisitHoldInput): Promise<string> {
  return createEvent({
    startIso: input.startIso,
    endIso: input.endIso,
    summary: `${HOME_VISIT_AWAITING_PREFIX}${homeVisitSummary(input.guestName, input.settings)}`,
    locationAddress: formatHomeAddress(input.homeAddress),
    visit: "home",
    guestName: input.guestName,
    phone: input.phone,
    email: input.email,
    notes: [
      ...homeVisitNotes(input.homeAddress, { fee: input.fee, state: "awaiting", orderNumber: input.order.number }),
      ...(input.notes ?? []),
      "",
      changeLine(),
    ],
    partySize: input.partySize,
    hold: { payBy: input.payBy, orderId: input.order.id },
  });
}

export type BookedVisit = {
  eventId: string;
  startIso: string;
  guestName: string;
  phone: string;
  email: string;
  appointmentType: ApptType;
  settings: AppointmentSettings;
  summary: string;
  visit: "home" | "studio";
  venue: string;
};

export async function announceBooking(input: BookedVisit): Promise<ContactSyncResult | "failed"> {
  const { eventId, summary } = input;
  const typeLabel = typeLabelOf(input.appointmentType, input.settings);
  const startsAt = new Date(Date.parse(input.startIso)).toISOString();
  await upsertPendingReminder({
    calendarEventId: eventId,
    phone: input.phone,
    guestName: input.guestName,
    appointmentType: input.appointmentType,
    startsAt,
  });

  const canMessage = input.settings.whatsappEnabled && isPhoneAllowed(input.phone);

  const missed = canMessage ? missedReminder(Date.parse(startsAt), Date.now()) : null;
  const target = {
    calendarEventId: eventId,
    phone: input.phone,
    guestName: input.guestName,
    startsAt,
  };
  if (missed) {
    try {
      if (missed === "day_before") {
        const { label } = resolveAppointmentType(summary, input.settings);
        await sendDayBeforeReminder({ ...target, typeLabel: reminderTypeLabel(label, input.visit) });
      } else {
        await sendMorningOfReminder({
          ...target,
          venue: input.venue,
          from: "pending",
        });
      }
    } catch (e) {
      console.error(`[appointments/book] ${missed} send`, e instanceof Error ? e.message : e);
    }
  }

  const confirmTemplate = process.env.WHATSAPP_TEMPLATE_CONFIRM?.trim();
  if (canMessage && !missed && confirmTemplate) {
    try {
      await sendTemplateMessage(input.phone, confirmTemplate, [
        input.guestName,
        formatDateSgt(input.startIso),
        formatTimeSgt(input.startIso),
        typeLabel,
      ]);
    } catch (e) {
      console.error("[appointments/book] confirmation send", e instanceof Error ? e.message : e);
    }
  }

  try {
    return await syncGuestContact({ name: input.guestName, phone: input.phone, email: input.email });
  } catch (ce) {
    console.error(
      `[appointments/book] contact sync failed for ${eventId}:`,
      ce instanceof Error ? ce.message : ce,
    );
    return "failed";
  }
}
