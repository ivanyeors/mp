import type { SupabaseClient } from "@supabase/supabase-js";

import { hasRoomFor, hasRoomForHomeVisit } from "@/lib/appointments/book-slot";
import { getGuestBooking, moveEvent, patchEventTimes, type GuestBooking } from "@/lib/appointments/calendar";
import { HOME_VISIT_PLACE_LABEL, HOME_VISIT_VENUE, reminderTypeLabel } from "@/lib/appointments/home-visit";
import { isPhoneAllowed } from "@/lib/appointments/phone";
import { getReminderByEventId, updateReminder } from "@/lib/appointments/reminders-db";
import { sendDayBeforeReminder, sendMorningOfReminder } from "@/lib/appointments/remind";
import type { AppointmentSettings } from "@/lib/appointments/settings";
import { getAppointmentSettings } from "@/lib/appointments/settings-store";
import { bookedHomeVisit, isOfferableHomeVisitSlot, isOfferableSlot, partySpanMs } from "@/lib/appointments/slots";
import { LIVE_STATUSES, missedReminder } from "@/lib/appointments/state";
import { matchAppointmentType } from "@/lib/appointments/type";
import { getLocation } from "@/lib/locations";
import { sgtDate } from "@/lib/readjustment/eligibility";
import { supabaseAdmin } from "@/lib/supabase/server";
import { sendTelegram } from "@/lib/telegram/notify";

export type BookingOwner = { customerId: string; email: string };

export type RescheduleRequest = { eventId: string; startIso: string; locationId?: string };

export type RescheduleRefusal =
  | "not_found"
  | "closed"
  | "not_bookable"
  | "location"
  | "location_required"
  | "home_visit_place"
  | "taken";

export type RescheduleOutcome =
  | { ok: true; startsAt: string; endsAt: string; locationName: string; partySize: number }
  | { ok: false; reason: RescheduleRefusal };

export function changeWindowOpen(startsAt: string, now: Date): boolean {
  return sgtDate(now) < sgtDate(startsAt);
}

export function isCustomisationEvent(summary: string, settings: AppointmentSettings): boolean {
  return matchAppointmentType(summary, settings)?.type === "customisation";
}

type OwnedBooking = { event: GuestBooking; readjustmentBookingId: string | null };

export async function findOwnedBooking(
  eventId: string,
  owner: BookingOwner,
  settings: AppointmentSettings,
  admin: SupabaseClient = supabaseAdmin(),
): Promise<OwnedBooking | null> {
  const event = await getGuestBooking(eventId);
  if (!event || event.state !== "live") return null;

  const lookup = admin.from("readjustment_bookings").select("id, customer_id, status, calendar_event_id");
  const { data, error } = await (event.readjustmentBookingId
    ? lookup.eq("id", event.readjustmentBookingId)
    : lookup.eq("calendar_event_id", event.id)
  ).maybeSingle();
  if (error) throw new Error(error.message);
  if (data || event.readjustmentBookingId) {
    const owned =
      data?.customer_id === owner.customerId && data.status === "booked" && data.calendar_event_id === event.id;
    return owned ? { event, readjustmentBookingId: data.id as string } : null;
  }

  const email = owner.email.trim().toLowerCase();
  const mine = !!email && event.guestEmail === email && isCustomisationEvent(event.summary, settings);
  return mine ? { event, readjustmentBookingId: null } : null;
}

export async function rescheduleOwnBooking(
  req: RescheduleRequest,
  owner: BookingOwner,
  now: Date = new Date(),
  admin: SupabaseClient = supabaseAdmin(),
): Promise<RescheduleOutcome> {
  const settings = await getAppointmentSettings();
  const owned = await findOwnedBooking(req.eventId, owner, settings, admin);
  if (!owned) return { ok: false, reason: "not_found" };
  const { event } = owned;
  if (!changeWindowOpen(event.startsAt, now)) return { ok: false, reason: "closed" };

  if (event.visit === "home") return moveHomeVisit(req, event, settings, now);
  if (!req.locationId) return { ok: false, reason: "location_required" };

  const party = event.partySize;
  const own = { startMs: Date.parse(event.startsAt), endMs: Date.parse(event.endsAt) };
  const startMs = Date.parse(req.startIso);
  if (!Number.isFinite(startMs)) return { ok: false, reason: "not_bookable" };
  const sameTime = startMs === own.startMs;
  const endMs = sameTime ? own.endMs : startMs + partySpanMs(party, settings);
  const startIso = new Date(startMs).toISOString();
  const endIso = new Date(endMs).toISOString();
  if (!sameTime && !isOfferableSlot(startIso, endIso, settings, now, party)) {
    return { ok: false, reason: "not_bookable" };
  }
  const location = await getLocation(req.locationId);
  if (!location?.address || !location.bookable) return { ok: false, reason: "location" };

  if (!(await hasRoomFor(startIso, party, settings, { excludeEventId: event.id }))) {
    return { ok: false, reason: "taken" };
  }

  await moveEvent(event.id, startIso, endIso, { id: location.id, address: location.address }, event.privateProps);

  if (owned.readjustmentBookingId) {
    const { data, error } = await admin
      .from("readjustment_bookings")
      .update({
        start_at: startIso,
        end_at: endIso,
        location_id: location.id,
        location_name: location.name,
        updated_at: now.toISOString(),
      })
      .eq("id", owned.readjustmentBookingId)
      .eq("status", "booked")
      .select("id");
    if (error || !data?.length) {
      await sendTelegram(
        [
          "⚠️ A customer moved their re-adjustment, but the booking record wasn't updated",
          `Booking ${owned.readjustmentBookingId} → ${startIso} at ${location.name}`,
          error ? `Database: ${error.message}` : "The booking was no longer booked when the change was saved.",
          "The calendar has the new time; check the booking in the Admin Panel.",
        ].join("\n"),
      );
    }
  }

  if (!sameTime) await rearmReminder(event, { startIso, venue: location.address }, settings, now);

  return { ok: true, startsAt: startIso, endsAt: endIso, locationName: location.name, partySize: party };
}

async function moveHomeVisit(
  req: RescheduleRequest,
  event: GuestBooking,
  settings: AppointmentSettings,
  now: Date,
): Promise<RescheduleOutcome> {
  if (req.locationId) return { ok: false, reason: "home_visit_place" };
  const startMs = Date.parse(req.startIso);
  if (!Number.isFinite(startMs)) return { ok: false, reason: "not_bookable" };

  const party = event.partySize;
  const moving = bookedHomeVisit(event);
  const startIso = new Date(startMs).toISOString();
  const endIso = new Date(startMs + moving.spanMinutes * 60_000).toISOString();
  if (!isOfferableHomeVisitSlot(startIso, endIso, settings, now, party, moving)) {
    return { ok: false, reason: "not_bookable" };
  }
  if (!(await hasRoomForHomeVisit(startIso, party, settings, { excludeEventId: event.id, moving }))) {
    return { ok: false, reason: "taken" };
  }

  await patchEventTimes(event.id, startIso, endIso);
  if (startMs !== Date.parse(event.startsAt)) {
    await rearmReminder(event, { startIso, venue: HOME_VISIT_VENUE }, settings, now);
  }
  return { ok: true, startsAt: startIso, endsAt: endIso, locationName: HOME_VISIT_PLACE_LABEL, partySize: party };
}

async function rearmReminder(
  event: GuestBooking,
  next: { startIso: string; venue: string },
  settings: AppointmentSettings,
  now: Date,
) {
  try {
    const reminder = await getReminderByEventId(event.id);
    if (!reminder || !LIVE_STATUSES.includes(reminder.status)) return;
    const claimed = await updateReminder(
      event.id,
      { status: "rescheduled", starts_at: next.startIso, offered_slots: null },
      reminder.status,
    );
    if (!claimed || !settings.whatsappEnabled || !isPhoneAllowed(reminder.phone)) return;
    const missed = missedReminder(Date.parse(next.startIso), now.getTime());
    const target = {
      calendarEventId: event.id,
      phone: reminder.phone,
      guestName: reminder.guest_name,
      startsAt: next.startIso,
    };
    if (missed === "day_before") {
      const label = matchAppointmentType(event.summary, settings)?.label ?? "appointment";
      const typeLabel = reminderTypeLabel(label, event.visit);
      await sendDayBeforeReminder({ ...target, typeLabel, from: "rescheduled" }, now);
    } else if (missed === "morning_of") {
      await sendMorningOfReminder({ ...target, venue: next.venue, from: "rescheduled" }, now);
    }
  } catch (e) {
    console.error("[appointments/reschedule] reminder", e instanceof Error ? e.message : e);
  }
}
