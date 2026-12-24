import { createEvent, listOccupancy } from "@/lib/appointments/calendar";
import { syncGuestContact, type ContactSyncResult } from "@/lib/appointments/contacts";
import { formatDateSgt, formatTimeSgt } from "@/lib/appointments/format";
import {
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

type StudioPlace = { location: { id: string; address: string }; homeAddress?: undefined; homeVisitFee?: undefined };

type HomePlace = { homeAddress: HomeAddress; homeVisitFee?: number; location?: undefined };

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

export async function bookCalendarSlot(input: BookSlotInput): Promise<BookSlotResult> {
  const typeLabel =
    input.appointmentType === "readjustment"
      ? input.settings.readjustmentSummaryMatch
      : input.settings.customisationSummaryMatch;
  const place = input.homeAddress
    ? {
        summarySuffix: " (Home visit)",
        address: formatHomeAddress(input.homeAddress),
        venue: HOME_VISIT_VENUE,
        notes: homeVisitNotes(input.homeAddress, input.homeVisitFee),
      }
    : { summarySuffix: "", address: input.location.address, venue: input.location.address, notes: [] };
  const summary = `${input.guestName} - ${typeLabel}${place.summarySuffix}`;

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
    notes: [...place.notes, ...(input.notes ?? []), "", `Change your booking: ${getSiteOrigin()}/account/bookings`],
    readjustmentBookingId: input.readjustmentBookingId,
    partySize: input.partySize,
  });
  await input.onEventCreated?.(eventId);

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
        await sendDayBeforeReminder({ ...target, typeLabel: reminderTypeLabel(label, input.homeAddress ? "home" : "studio") });
      } else {
        await sendMorningOfReminder({
          ...target,
          venue: place.venue,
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

  let contact: ContactSyncResult | "failed" = "failed";
  try {
    contact = await syncGuestContact({ name: input.guestName, phone: input.phone, email: input.email });
  } catch (ce) {
    console.error(
      `[appointments/book] contact sync failed for ${eventId}:`,
      ce instanceof Error ? ce.message : ce,
    );
  }

  return { eventId, contact };
}
