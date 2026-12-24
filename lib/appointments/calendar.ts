import { getGoogleAccessToken } from "./google-auth";
import {
  HOME_VISIT_PAY_PROP,
  HOME_VISIT_PLACE_LABEL,
  HOME_VISIT_VENUE,
  homeVisitPayState,
  isHomeVisit,
  isUnpaidHomeVisit,
  visitKindOf,
  type VisitKind,
} from "./home-visit";
import { normalizePhone } from "./phone";
import { matchAppointmentType, resolveAppointmentType } from "./type";
import type { AppointmentSettings, AppointmentType } from "./settings";
import type { BusyInterval, EventGuest, Occupancy } from "./slots";
import {
  LOCATION_ID_PROP,
  READJUSTMENT_BOOKING_PROP,
  partySizeOf,
  addSgtDays,
  buildEventInsertBody,
  sgtLocalToUtcMs,
  sgtParts,
  widenByTravel,
} from "./slots";

const CAL_BASE = "https://www.googleapis.com/calendar/v3";

export type CalendarGuestEvent = {
  id: string;
  summary: string;
  startsAt: string;
  endsAt: string;
  location: string | null;
  guestName: string;
  phone: string;
  email: string | null;
  appointmentType: AppointmentType;
  bookingUrl: string;
  typeLabel: string;
  guestDeclined: boolean;
  visit: VisitKind;
};

export type EventState = "live" | "declined" | "cancelled" | "gone";

export type CalendarRangeEvent = {
  id: string;
  summary: string;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  kind: "appointment" | "busy";
  description: string | null;
  eventType: string | null;
  location: string | null;
  locationId: string | null;
  locationName: string | null;
  guestName: string | null;
  phone: string | null;
  appointmentType: AppointmentType | null;
  typeLabel: string | null;
  rsvp: "accepted" | "declined" | "tentative" | "needsAction" | null;
  cancelled: boolean;
  readjustmentBookingId: string | null;
  partySize: number | null;
  visit: VisitKind;
  siteBlock: boolean;
};

export const SITE_BLOCK_PROP = "mpSiteBlock";

export type GCalEvent = {
  id?: string;
  status?: string;
  updated?: string;
  summary?: string;
  location?: string;
  description?: string;
  eventType?: string;
  transparency?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  attendees?: Array<{
    displayName?: string;
    email?: string;
    self?: boolean;
    responseStatus?: string;
  }>;
  extendedProperties?: { private?: Record<string, string>; shared?: Record<string, string> };
};

export type LocationRef = { id: string; name: string; address: string | null };

function normalizeAddress(a: string | null | undefined): string {
  return (a ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

export function resolveEventLocation(
  ev: Pick<GCalEvent, "location" | "extendedProperties">,
  locations: readonly LocationRef[],
): LocationRef | null {
  if (isHomeVisit(ev.extendedProperties?.private)) return null;
  const stamped = ev.extendedProperties?.private?.[LOCATION_ID_PROP];
  if (stamped) {
    const byId = locations.find((l) => l.id === stamped);
    if (byId) return byId;
  }
  const addr = normalizeAddress(ev.location);
  if (!addr) return null;
  return locations.find((l) => normalizeAddress(l.address) === addr) ?? null;
}

function guestRsvp(
  ev: GCalEvent,
): "accepted" | "declined" | "tentative" | "needsAction" {
  const s = (ev.attendees ?? []).find((a) => !a.self)?.responseStatus;
  return s === "accepted" || s === "declined" || s === "tentative" ? s : "needsAction";
}

export function plainDescription(html: string | null | undefined): string | null {
  if (!html?.trim()) return null;
  const text = html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{2,}/g, "\n")
    .trim();
  return text || null;
}

function isGCalBusyKind(ev: GCalEvent, matched: boolean): boolean {
  if (matched) return false;
  const t = (ev.eventType ?? "default").toLowerCase();
  if (t === "outofoffice" || t === "focustime") return true;
  if (ev.transparency === "transparent") return false;
  return true;
}

export function mapGCalItemToRangeEvent(
  ev: GCalEvent,
  settings: AppointmentSettings,
  opts: { includeCancelled?: boolean; locations?: readonly LocationRef[]; nowMs?: number } = {},
): CalendarRangeEvent | null {
  if (!ev.id) return null;
  const cancelled = ev.status === "cancelled";
  if (cancelled && !opts.includeCancelled) return null;

  const eventType = (ev.eventType ?? "default").toLowerCase();
  if (eventType === "workinglocation" || eventType === "birthday") return null;
  if (homeVisitPayState(ev.extendedProperties?.private, opts.nowMs ?? Date.now()) === "lapsed") return null;

  const matched = matchAppointmentType(ev.summary, settings);
  if (cancelled && !matched) return null;
  if (!matched && ev.transparency === "transparent") return null;

  const allDay = Boolean(ev.start?.date && !ev.start.dateTime);
  let startsAt: string;
  let endsAt: string;
  if (allDay) {
    if (!ev.start?.date || !ev.end?.date) return null;
    startsAt = ev.start.date;
    endsAt = ev.end.date;
  } else {
    if (!ev.start?.dateTime || !ev.end?.dateTime) return null;
    startsAt = ev.start.dateTime;
    endsAt = ev.end.dateTime;
  }

  const busy = isGCalBusyKind(ev, matched != null);
  const visit = busy ? "studio" : visitKindOf(ev.extendedProperties?.private);
  const phone = extractPhoneFromEvent(ev);
  const guestName = extractGuestName(ev);
  const description = plainDescription(ev.description);
  const summary =
    ev.summary?.trim() || description?.split("\n")[0]?.trim() || "(No title)";
  const resolved = busy ? null : resolveEventLocation(ev, opts.locations ?? []);

  return {
    id: ev.id,
    summary,
    startsAt,
    endsAt,
    allDay,
    kind: busy ? "busy" : "appointment",
    description,
    eventType: ev.eventType ?? null,
    location: ev.location?.trim() || null,
    locationId: resolved?.id ?? null,
    locationName: visit === "home" ? HOME_VISIT_PLACE_LABEL : (resolved?.name ?? null),
    visit,
    guestName,
    phone,
    appointmentType: matched?.type ?? null,
    typeLabel: matched?.label ?? null,
    rsvp: busy ? null : guestRsvp(ev),
    cancelled,
    readjustmentBookingId: busy
      ? null
      : (ev.extendedProperties?.private?.[READJUSTMENT_BOOKING_PROP] ?? null),
    partySize: busy ? null : partySizeOf(ev.extendedProperties?.private),
    siteBlock: ev.extendedProperties?.private?.[SITE_BLOCK_PROP] === "1",
  };
}

function calendarId(): string {
  return process.env.GOOGLE_CALENDAR_ID?.trim() || "primary";
}

export function toGCalRfc3339(iso: string): string {
  const s = iso.trim();
  if (/[zZ]$|[+-]\d{2}:\d{2}$/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) return `${s}+08:00`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s}T00:00:00+08:00`;
  return s;
}

async function calFetch(path: string, init?: RequestInit): Promise<Response> {
  const token = await getGoogleAccessToken();
  return fetch(`${CAL_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });
}

export function formatGoogleCalendarError(status: number, body: string): string {
  let message = body.slice(0, 400);
  try {
    const json = JSON.parse(body) as { error?: { message?: string } };
    if (json.error?.message) message = json.error.message;
  } catch {}
  if (
    status === 403 &&
    /Calendar API has not been used|has been disabled|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(
      message,
    )
  ) {
    return (
      "Google Calendar API is disabled (or missing scope) on the OAuth GCP project. " +
      "Enable calendar-json.googleapis.com for that project, then retry. " +
      `(${message})`
    );
  }
  return `Calendar list failed (${status}): ${message}`;
}

export function extractPhoneFromEvent(ev: {
  summary?: string;
  description?: string;
  location?: string;
  extendedProperties?: { private?: Record<string, string> };
}): string | null {
  const home = isHomeVisit(ev.extendedProperties?.private);
  if (home) {
    const line = /^phone:\s*(.+)$/im.exec(plainDescription(ev.description) ?? "");
    const stated = line && normalizePhone(line[1]!);
    if (stated) return stated;
  }
  const blob = [ev.description, ev.summary, home ? null : ev.location].filter(Boolean).join("\n");
  const patterns = [
    /\+65[\s-]?\d{4}[\s-]?\d{4}/,
    /\b65[\s-]?\d{4}[\s-]?\d{4}\b/,
    /\b[689]\d{3}[\s-]?\d{4}\b/,
  ];
  for (const re of patterns) {
    const m = blob.match(re);
    if (m) {
      const n = normalizePhone(m[0]);
      if (n) return n;
    }
  }
  return null;
}

export function extractGuestName(ev: GCalEvent): string | null {
  const attendee = (ev.attendees ?? []).find((a) => !a.self);
  if (attendee?.displayName?.trim()) return attendee.displayName.trim();
  if (attendee?.email?.trim()) {
    const local = attendee.email.split("@")[0]?.trim();
    if (local) return local;
  }
  const summary = ev.summary?.trim() ?? "";
  const dash = summary.split(/\s[-–—]\s/);
  if (dash.length >= 2 && dash[0]!.trim().length >= 2) return dash[0]!.trim();
  return null;
}

export function extractGuestEmail(ev: GCalEvent): string | null {
  const attendee = (ev.attendees ?? []).find((a) => !a.self && a.email?.trim());
  if (attendee?.email) return attendee.email.trim().toLowerCase();
  const text = plainDescription(ev.description) ?? "";
  const m = text.match(/email\s*:\s*([^\s<>]+@[^\s<>]+)/i);
  return m?.[1]?.trim().toLowerCase() ?? null;
}

function sgtDayBounds(now: Date, dayOffset: number): { timeMin: string; timeMax: string } {
  const p = sgtParts(now.getTime());
  const day = addSgtDays(p.y, p.m, p.d, dayOffset);
  const next = addSgtDays(day.y, day.m, day.d, 1);
  const start = sgtLocalToUtcMs(day.y, day.m, day.d, 0, 0);
  const end = sgtLocalToUtcMs(next.y, next.m, next.d, 0, 0);
  return {
    timeMin: new Date(start).toISOString(),
    timeMax: new Date(end).toISOString(),
  };
}

export async function listDayEvents(
  dayOffset: number,
  settings: AppointmentSettings,
  now: Date = new Date(),
): Promise<CalendarGuestEvent[]> {
  const { timeMin, timeMax } = sgtDayBounds(now, dayOffset);
  return listGuestEvents(timeMin, timeMax, settings);
}

export function mapGCalItemToGuestEvent(
  ev: GCalEvent,
  settings: AppointmentSettings,
): CalendarGuestEvent | null {
  if (!ev.id) return null;
  if (ev.status === "cancelled") return null;
  if (ev.start?.date && !ev.start.dateTime) return null;
  if (!ev.start?.dateTime || !ev.end?.dateTime) return null;
  if (isUnpaidHomeVisit(homeVisitPayState(ev.extendedProperties?.private, Date.now()))) return null;

  const phone = extractPhoneFromEvent(ev);
  const guestName = extractGuestName(ev);
  if (!phone || !guestName) return null;

  const resolved = resolveAppointmentType(ev.summary, settings);
  return {
    id: ev.id,
    summary: ev.summary ?? "",
    startsAt: ev.start.dateTime,
    endsAt: ev.end.dateTime,
    location: ev.location?.trim() || null,
    guestName,
    phone,
    email: extractGuestEmail(ev),
    appointmentType: resolved.type,
    bookingUrl: resolved.bookingUrl,
    typeLabel: resolved.label,
    guestDeclined: guestRsvp(ev) === "declined",
    visit: visitKindOf(ev.extendedProperties?.private),
  };
}

export function eventStateOf(ev: GCalEvent): EventState {
  if (ev.status === "cancelled") return "cancelled";
  return guestRsvp(ev) === "declined" ? "declined" : "live";
}

export async function listGuestEvents(
  timeMinIso: string,
  timeMaxIso: string,
  settings: AppointmentSettings,
): Promise<CalendarGuestEvent[]> {
  const id = encodeURIComponent(calendarId());
  const qs = new URLSearchParams({
    timeMin: toGCalRfc3339(timeMinIso),
    timeMax: toGCalRfc3339(timeMaxIso),
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "250",
  });
  const res = await calFetch(`/calendars/${id}/events?${qs}`);
  if (!res.ok) {
    throw new Error(formatGoogleCalendarError(res.status, await res.text()));
  }
  const json = (await res.json()) as { items?: GCalEvent[] };
  const out: CalendarGuestEvent[] = [];
  for (const ev of json.items ?? []) {
    const mapped = mapGCalItemToGuestEvent(ev, settings);
    if (mapped) out.push(mapped);
  }
  return out;
}

export async function listRangeEvents(
  timeMinIso: string,
  timeMaxIso: string,
  settings: AppointmentSettings,
  locations: readonly LocationRef[] = [],
): Promise<CalendarRangeEvent[]> {
  const id = encodeURIComponent(calendarId());
  const qs = new URLSearchParams({
    timeMin: toGCalRfc3339(timeMinIso),
    timeMax: toGCalRfc3339(timeMaxIso),
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "250",
  });
  if (settings.showCancelled) qs.set("showDeleted", "true");
  const res = await calFetch(`/calendars/${id}/events?${qs}`);
  if (!res.ok) {
    throw new Error(formatGoogleCalendarError(res.status, await res.text()));
  }
  const json = (await res.json()) as { items?: GCalEvent[] };
  const out: CalendarRangeEvent[] = [];

  for (const ev of json.items ?? []) {
    const mapped = mapGCalItemToRangeEvent(ev, settings, {
      includeCancelled: settings.showCancelled,
      locations,
    });
    if (mapped) out.push(mapped);
  }
  return out;
}

function sgtDateMs(ymd: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  return m ? sgtLocalToUtcMs(Number(m[1]), Number(m[2]), Number(m[3]), 0, 0) : null;
}

function eventSpanMs(ev: GCalEvent): BusyInterval | null {
  const startMs = ev.start?.dateTime ? Date.parse(ev.start.dateTime) : sgtDateMs(ev.start?.date ?? "");
  const endMs = ev.end?.dateTime ? Date.parse(ev.end.dateTime) : sgtDateMs(ev.end?.date ?? "");
  if (startMs == null || endMs == null || !Number.isFinite(startMs) || !Number.isFinite(endMs)) return null;
  return startMs < endMs ? { startMs, endMs } : null;
}

export function occupancyFromEvents(
  items: readonly GCalEvent[],
  settings: AppointmentSettings,
  opts: { excludeEventId?: string; nowMs?: number } = {},
): Occupancy {
  const occ: Occupancy = { blocks: [], seats: [], homeVisits: [] };
  const nowMs = opts.nowMs ?? Date.now();
  for (const ev of items) {
    if (ev.id && ev.id === opts.excludeEventId) continue;
    if (ev.status === "cancelled" || ev.transparency === "transparent") continue;
    if (homeVisitPayState(ev.extendedProperties?.private, nowMs) === "lapsed") continue;
    const eventType = (ev.eventType ?? "default").toLowerCase();
    if (eventType === "workinglocation" || eventType === "birthday") continue;
    if ((ev.attendees ?? []).some((a) => a.self && a.responseStatus === "declined")) continue;
    const span = eventSpanMs(ev);
    if (!span) continue;
    const timed = Boolean(ev.start?.dateTime);
    const appointment = timed && eventType === "default" && matchAppointmentType(ev.summary, settings) != null;
    const priv = ev.extendedProperties?.private;
    if (!appointment) occ.blocks.push(span);
    else if (isHomeVisit(priv)) occ.homeVisits.push(widenByTravel(span, settings));
    else occ.seats.push({ ...span, party: partySizeOf(priv) });
  }
  return occ;
}

export async function listOccupancy(
  timeMinIso: string,
  timeMaxIso: string,
  settings: AppointmentSettings,
  opts: { excludeEventId?: string } = {},
): Promise<Occupancy> {
  const id = encodeURIComponent(calendarId());
  const items: GCalEvent[] = [];
  const travelReachMs = 2 * settings.homeVisitTravelMinutes * 60_000;
  const timeMin = new Date(Date.parse(toGCalRfc3339(timeMinIso)) - travelReachMs).toISOString();
  const timeMax = new Date(Date.parse(toGCalRfc3339(timeMaxIso)) + travelReachMs).toISOString();
  let pageToken: string | undefined;
  do {
    const qs = new URLSearchParams({
      timeMin,
      timeMax,
      singleEvents: "true",
      maxResults: "2500",
    });
    if (pageToken) qs.set("pageToken", pageToken);
    const res = await calFetch(`/calendars/${id}/events?${qs}`);
    if (!res.ok) {
      throw new Error(formatGoogleCalendarError(res.status, await res.text()));
    }
    const json = (await res.json()) as { items?: GCalEvent[]; nextPageToken?: string };
    items.push(...(json.items ?? []));
    pageToken = json.nextPageToken;
  } while (pageToken);
  return occupancyFromEvents(items, settings, opts);
}

export async function patchEventTimes(
  eventId: string,
  startIso: string,
  endIso: string,
): Promise<void> {
  const id = encodeURIComponent(calendarId());
  const eid = encodeURIComponent(eventId);
  const res = await calFetch(`/calendars/${id}/events/${eid}?sendUpdates=all`, {
    method: "PATCH",
    body: JSON.stringify({
      start: { dateTime: startIso, timeZone: "Asia/Singapore" },
      end: { dateTime: endIso, timeZone: "Asia/Singapore" },
    }),
  });
  if (!res.ok) {
    throw new Error(`events.patch failed (${res.status}): ${await res.text()}`);
  }
}

// ponytail: sendUpdates=all only mails the attendee because the token is a user-delegated
// OAuth grant (admin@mpillow.com refresh token, per google-auth.ts). A bare service-account
// JWT 403s forbiddenForServiceAccounts here — upgrade path is domain-wide delegation with an
// impersonation subject.
export async function createEvent(guest: EventGuest): Promise<string> {
  const id = encodeURIComponent(calendarId());
  const res = await calFetch(`/calendars/${id}/events?sendUpdates=all`, {
    method: "POST",
    body: JSON.stringify(buildEventInsertBody(guest)),
  });
  if (!res.ok) {
    throw new Error(`events.insert failed (${res.status}): ${await res.text()}`);
  }
  const json = (await res.json()) as { id?: string };
  if (!json.id) throw new Error("events.insert returned no event id");
  return json.id;
}

export function buildBlockInsertBody(startIso: string, endIso: string) {
  return {
    summary: "Blocked",
    description: "Blocked from the Mpillow Admin Panel. Customers can't book this time.",
    start: { dateTime: startIso, timeZone: "Asia/Singapore" as const },
    end: { dateTime: endIso, timeZone: "Asia/Singapore" as const },
    extendedProperties: { private: { [SITE_BLOCK_PROP]: "1" } },
  };
}

export async function createBlockEvent(startIso: string, endIso: string): Promise<string> {
  const id = encodeURIComponent(calendarId());
  const res = await calFetch(`/calendars/${id}/events`, {
    method: "POST",
    body: JSON.stringify(buildBlockInsertBody(startIso, endIso)),
  });
  if (!res.ok) {
    throw new Error(formatGoogleCalendarError(res.status, await res.text()));
  }
  const json = (await res.json()) as { id?: string };
  if (!json.id) throw new Error("events.insert returned no event id");
  return json.id;
}

export async function deleteBlockEvent(eventId: string): Promise<"deleted" | "not_a_block"> {
  const id = encodeURIComponent(calendarId());
  const res = await calFetch(`/calendars/${id}/events/${encodeURIComponent(eventId)}`);
  if (res.status === 404 || res.status === 410) return "deleted";
  if (!res.ok) throw new Error(formatGoogleCalendarError(res.status, await res.text()));
  const ev = (await res.json()) as GCalEvent;
  if (ev.extendedProperties?.private?.[SITE_BLOCK_PROP] !== "1") return "not_a_block";
  await deleteEvent(eventId);
  return "deleted";
}

export async function deleteEvent(eventId: string): Promise<void> {
  const id = encodeURIComponent(calendarId());
  const eid = encodeURIComponent(eventId);
  const res = await calFetch(`/calendars/${id}/events/${eid}?sendUpdates=all`, {
    method: "DELETE",
  });
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    throw new Error(`events.delete failed (${res.status}): ${await res.text()}`);
  }
}

export async function getEvent(eventId: string): Promise<GCalEvent | null> {
  const id = encodeURIComponent(calendarId());
  const res = await calFetch(`/calendars/${id}/events/${encodeURIComponent(eventId)}`);
  if (res.status === 404 || res.status === 410) return null;
  if (!res.ok) throw new Error(formatGoogleCalendarError(res.status, await res.text()));
  const ev = (await res.json()) as GCalEvent;
  return ev.status === "cancelled" ? null : ev;
}

export type HeldEventPatch = {
  summary: string;
  description: string;
  privateProps: Record<string, string>;
  attendee?: { email: string; displayName: string };
};

export function buildHeldEventPatch(patch: HeldEventPatch) {
  return {
    summary: patch.summary,
    description: patch.description,
    ...(patch.attendee ? { attendees: [patch.attendee] } : {}),
    extendedProperties: { private: { ...patch.privateProps, [HOME_VISIT_PAY_PROP]: "paid" } },
  };
}

export async function patchHeldEvent(eventId: string, patch: HeldEventPatch): Promise<void> {
  const id = encodeURIComponent(calendarId());
  const eid = encodeURIComponent(eventId);
  const res = await calFetch(`/calendars/${id}/events/${eid}?sendUpdates=all`, {
    method: "PATCH",
    body: JSON.stringify(buildHeldEventPatch(patch)),
  });
  if (!res.ok) {
    throw new Error(`events.patch failed (${res.status}): ${await res.text()}`);
  }
}

export async function listLapsedHoldIds(timeMinIso: string, timeMaxIso: string, nowMs: number): Promise<string[]> {
  const id = encodeURIComponent(calendarId());
  const out: string[] = [];
  let pageToken: string | undefined;
  do {
    const qs = new URLSearchParams({
      timeMin: toGCalRfc3339(timeMinIso),
      timeMax: toGCalRfc3339(timeMaxIso),
      singleEvents: "true",
      maxResults: "2500",
      privateExtendedProperty: `${HOME_VISIT_PAY_PROP}=awaiting`,
    });
    if (pageToken) qs.set("pageToken", pageToken);
    const res = await calFetch(`/calendars/${id}/events?${qs}`);
    if (!res.ok) throw new Error(formatGoogleCalendarError(res.status, await res.text()));
    const json = (await res.json()) as { items?: GCalEvent[]; nextPageToken?: string };
    for (const ev of json.items ?? []) {
      if (ev.id && ev.status !== "cancelled" && homeVisitPayState(ev.extendedProperties?.private, nowMs) === "lapsed") {
        out.push(ev.id);
      }
    }
    pageToken = json.nextPageToken;
  } while (pageToken);
  return out;
}

export async function getEventState(eventId: string): Promise<EventState> {
  const id = encodeURIComponent(calendarId());
  const eid = encodeURIComponent(eventId);
  const res = await calFetch(`/calendars/${id}/events/${eid}`);
  if (res.status === 404 || res.status === 410) return "gone";
  if (!res.ok) {
    throw new Error(formatGoogleCalendarError(res.status, await res.text()));
  }
  return eventStateOf((await res.json()) as GCalEvent);
}

export type EventTiming = { startsAt: string | null; updatedAt: string | null };

export async function getEventTiming(eventId: string): Promise<EventTiming | null> {
  const id = encodeURIComponent(calendarId());
  const eid = encodeURIComponent(eventId);
  const res = await calFetch(`/calendars/${id}/events/${eid}`);
  if (res.status === 404 || res.status === 410) return null;
  if (!res.ok) {
    throw new Error(formatGoogleCalendarError(res.status, await res.text()));
  }
  const ev = (await res.json()) as GCalEvent;
  return { startsAt: ev.start?.dateTime ?? null, updatedAt: ev.updated ?? null };
}

export type GuestBooking = {
  id: string;
  summary: string;
  startsAt: string;
  endsAt: string;
  state: EventState;
  guestEmail: string | null;
  location: string | null;
  locationId: string | null;
  readjustmentBookingId: string | null;
  partySize: number;
  visit: VisitKind;
  privateProps: Record<string, string>;
};

export function toGuestBooking(ev: GCalEvent): GuestBooking | null {
  if (!ev.id || !ev.start?.dateTime || !ev.end?.dateTime) return null;
  const priv = ev.extendedProperties?.private ?? {};
  if (isUnpaidHomeVisit(homeVisitPayState(priv, Date.now()))) return null;
  return {
    id: ev.id,
    summary: ev.summary ?? "",
    startsAt: ev.start.dateTime,
    endsAt: ev.end.dateTime,
    state: eventStateOf(ev),
    guestEmail: extractGuestEmail(ev),
    location: ev.location?.trim() || null,
    locationId: isHomeVisit(priv) ? null : (priv[LOCATION_ID_PROP] ?? null),
    readjustmentBookingId: priv[READJUSTMENT_BOOKING_PROP] ?? null,
    partySize: partySizeOf(priv),
    visit: visitKindOf(priv),
    privateProps: priv,
  };
}

export async function getGuestBooking(eventId: string): Promise<GuestBooking | null> {
  const id = encodeURIComponent(calendarId());
  const eid = encodeURIComponent(eventId);
  const res = await calFetch(`/calendars/${id}/events/${eid}`);
  if (res.status === 404 || res.status === 410) return null;
  if (!res.ok) {
    throw new Error(formatGoogleCalendarError(res.status, await res.text()));
  }
  return toGuestBooking((await res.json()) as GCalEvent);
}

export async function listGuestBookings(
  email: string,
  timeMinIso: string,
  timeMaxIso: string,
): Promise<GuestBooking[]> {
  const want = email.trim().toLowerCase();
  if (!want) return [];
  const id = encodeURIComponent(calendarId());
  const qs = new URLSearchParams({
    q: want,
    timeMin: toGCalRfc3339(timeMinIso),
    timeMax: toGCalRfc3339(timeMaxIso),
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "50",
  });
  const res = await calFetch(`/calendars/${id}/events?${qs}`);
  if (!res.ok) {
    throw new Error(formatGoogleCalendarError(res.status, await res.text()));
  }
  const json = (await res.json()) as { items?: GCalEvent[] };
  const out: GuestBooking[] = [];
  for (const ev of json.items ?? []) {
    const b = toGuestBooking(ev);
    if (b && b.guestEmail === want) out.push(b);
  }
  return out;
}

export async function moveEvent(
  eventId: string,
  startIso: string,
  endIso: string,
  location: { id: string; address: string },
  privateProps: Record<string, string>,
): Promise<void> {
  if (isHomeVisit(privateProps)) return patchEventTimes(eventId, startIso, endIso);
  const id = encodeURIComponent(calendarId());
  const eid = encodeURIComponent(eventId);
  const res = await calFetch(`/calendars/${id}/events/${eid}?sendUpdates=all`, {
    method: "PATCH",
    body: JSON.stringify({
      start: { dateTime: startIso, timeZone: "Asia/Singapore" },
      end: { dateTime: endIso, timeZone: "Asia/Singapore" },
      location: location.address,
      extendedProperties: { private: { ...privateProps, [LOCATION_ID_PROP]: location.id } },
    }),
  });
  if (!res.ok) {
    throw new Error(`events.patch failed (${res.status}): ${await res.text()}`);
  }
}

export async function listChangedEventStates(
  updatedMinIso: string,
): Promise<Array<{ id: string; state: EventState }>> {
  const id = encodeURIComponent(calendarId());
  const out: Array<{ id: string; state: EventState }> = [];
  let pageToken: string | undefined;
  do {
    const qs = new URLSearchParams({
      updatedMin: toGCalRfc3339(updatedMinIso),
      showDeleted: "true",
      singleEvents: "true",
      maxResults: "250",
    });
    if (pageToken) qs.set("pageToken", pageToken);
    const res = await calFetch(`/calendars/${id}/events?${qs}`);
    if (!res.ok) {
      throw new Error(formatGoogleCalendarError(res.status, await res.text()));
    }
    const json = (await res.json()) as { items?: GCalEvent[]; nextPageToken?: string };
    for (const ev of json.items ?? []) {
      if (ev.id) out.push({ id: ev.id, state: eventStateOf(ev) });
    }
    pageToken = json.nextPageToken;
  } while (pageToken);
  return out;
}

export async function watchCalendarEvents(input: {
  channelId: string;
  token: string;
  address: string;
  ttlSeconds: number;
}): Promise<{ resourceId: string; expirationMs: number }> {
  const id = encodeURIComponent(calendarId());
  const res = await calFetch(`/calendars/${id}/events/watch`, {
    method: "POST",
    body: JSON.stringify({
      id: input.channelId,
      type: "web_hook",
      address: input.address,
      token: input.token,
      params: { ttl: String(input.ttlSeconds) },
    }),
  });
  if (!res.ok) {
    throw new Error(`events.watch failed (${res.status}): ${await res.text()}`);
  }
  const json = (await res.json()) as { resourceId?: string; expiration?: string };
  const expirationMs = Number(json.expiration);
  if (!json.resourceId || !Number.isFinite(expirationMs)) {
    throw new Error("events.watch returned no resourceId / expiration");
  }
  return { resourceId: json.resourceId, expirationMs };
}

export async function stopCalendarChannel(channelId: string, resourceId: string): Promise<void> {
  const res = await calFetch("/channels/stop", {
    method: "POST",
    body: JSON.stringify({ id: channelId, resourceId }),
  });
  if (!res.ok && res.status !== 404) {
    throw new Error(`channels.stop failed (${res.status}): ${await res.text()}`);
  }
}

export function venueForEvent(
  location: string | null | undefined,
  settingsVenue: string,
  visit: VisitKind,
): string {
  if (visit === "home") return HOME_VISIT_VENUE;
  return location?.trim() || settingsVenue;
}
