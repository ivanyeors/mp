import { minutesOf, type AppointmentSettings } from "./settings";

export type BusyInterval = { startMs: number; endMs: number };

export type SlotOffer = {
  startIso: string;
  endIso: string;
  id: string;
};

const SGT_OFFSET_MS = 8 * 60 * 60 * 1000;

export function sgtParts(ms: number): {
  y: number;
  m: number;
  d: number;
  hour: number;
  minute: number;
  dow: number;
} {
  const sgt = new Date(ms + SGT_OFFSET_MS);
  return {
    y: sgt.getUTCFullYear(),
    m: sgt.getUTCMonth() + 1,
    d: sgt.getUTCDate(),
    hour: sgt.getUTCHours(),
    minute: sgt.getUTCMinutes(),
    dow: sgt.getUTCDay(),
  };
}

export function sgtLocalToUtcMs(
  y: number,
  m: number,
  d: number,
  hour: number,
  minute = 0,
): number {
  return Date.UTC(y, m - 1, d, hour, minute, 0) - SGT_OFFSET_MS;
}

export function calendarWallToInstant(wall: Date): Date {
  return new Date(wall.getTime() - SGT_OFFSET_MS);
}

export function instantToCalendarWall(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms + SGT_OFFSET_MS).toISOString().slice(0, 19);
}

function overlaps(
  startMs: number,
  endMs: number,
  busy: BusyInterval[],
): boolean {
  for (const b of busy) {
    if (startMs < b.endMs && endMs > b.startMs) return true;
  }
  return false;
}

export const MAX_PARTY_SIZE = 4;

export type SeatedBooking = BusyInterval & { party: number };

export type Occupancy = { blocks: BusyInterval[]; seats: SeatedBooking[] };

export type BusyOrOccupancy = BusyInterval[] | Occupancy;

function toOccupancy(taken: BusyOrOccupancy): Occupancy {
  return Array.isArray(taken) ? { blocks: taken, seats: [] } : taken;
}

export function partySeatsPerSlot(party: number, capacity: number): number[] {
  const per = Math.max(1, capacity);
  const out: number[] = [];
  for (let left = Math.max(1, party); left > 0; left -= per) out.push(Math.min(per, left));
  return out;
}

export function partySpanMs(party: number, settings: AppointmentSettings): number {
  return partySeatsPerSlot(party, settings.slotCapacity).length * Math.max(1, settings.durationMinutes) * 60_000;
}

export function seatsTaken(
  seats: readonly SeatedBooking[],
  startMs: number,
  endMs: number,
  settings: AppointmentSettings,
): number {
  const slotMs = Math.max(1, settings.durationMinutes) * 60_000;
  const per = Math.max(1, settings.slotCapacity);
  let used = 0;
  for (const b of seats) {
    if (!(startMs < b.endMs && endMs > b.startMs)) continue;
    const firstSegment = Math.floor((Math.max(startMs, b.startMs) - b.startMs) / slotMs);
    used += Math.max(1, Math.min(per, b.party - firstSegment * per));
  }
  return used;
}

export function partyFits(
  taken: BusyOrOccupancy,
  settings: AppointmentSettings,
  startMs: number,
  party: number,
): boolean {
  const { blocks, seats } = toOccupancy(taken);
  const slotMs = Math.max(1, settings.durationMinutes) * 60_000;
  return partySeatsPerSlot(party, settings.slotCapacity).every((need, i) => {
    const from = startMs + i * slotMs;
    const to = from + slotMs;
    if (overlaps(from, to, blocks)) return false;
    return seatsTaken(seats, from, to, settings) + need <= settings.slotCapacity;
  });
}

export function addSgtDays(y: number, m: number, d: number, days: number): {
  y: number;
  m: number;
  d: number;
} {
  const utc = Date.UTC(y, m - 1, d + days);
  const dt = new Date(utc);
  return {
    y: dt.getUTCFullYear(),
    m: dt.getUTCMonth() + 1,
    d: dt.getUTCDate(),
  };
}

/** ponytail: O(n) scan per slot; fine for small admin block lists. */
export function blockedRangesToBusy(
  ranges: { start: string; end: string }[],
): BusyInterval[] {
  return ranges
    .map((r) => ({ startMs: Date.parse(r.start), endMs: Date.parse(r.end) }))
    .filter((r) => Number.isFinite(r.startMs) && Number.isFinite(r.endMs) && r.startMs < r.endMs);
}

export type SgtDay = { y: number; m: number; d: number };

export function listDaySlots(
  taken: BusyOrOccupancy,
  settings: AppointmentSettings,
  day: SgtDay,
  now: Date = new Date(),
  party = 1,
): SlotOffer[] {
  const dow = new Date(Date.UTC(day.y, day.m - 1, day.d)).getUTCDay();
  const windows = settings.availability[dow] ?? [];
  if (!windows.length) return [];

  const duration = Math.max(1, settings.durationMinutes);
  const span = partySeatsPerSlot(party, settings.slotCapacity).length * duration;
  const nowMs = now.getTime();
  const occ = toOccupancy(taken);
  const all: Occupancy = {
    blocks: [...occ.blocks, ...blockedRangesToBusy(settings.blockedRanges)],
    seats: occ.seats,
  };
  const out: SlotOffer[] = [];

  for (const w of windows) {
    const from = minutesOf(w.start);
    const to = minutesOf(w.end);
    if (from == null || to == null) continue;
    for (let t = from; t + span <= to; t += duration) {
      const startMs = sgtLocalToUtcMs(day.y, day.m, day.d, Math.floor(t / 60), t % 60);
      if (startMs <= nowMs) continue;
      if (!partyFits(all, settings, startMs, party)) continue;

      const startIso = new Date(startMs).toISOString();
      out.push({
        startIso,
        endIso: new Date(startMs + span * 60_000).toISOString(),
        id: `slot_${startIso}`,
      });
    }
  }
  return out;
}

const MAX_BOOKING_AHEAD_MS = 366 * 24 * 60 * 60 * 1000;

export function isOfferableSlot(
  startIso: string,
  endIso: string,
  settings: AppointmentSettings,
  now: Date = new Date(),
  party = 1,
): boolean {
  const startMs = Date.parse(startIso);
  const endMs = Date.parse(endIso);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return false;
  if (startMs - now.getTime() > MAX_BOOKING_AHEAD_MS) return false;
  const p = sgtParts(startMs);
  return listDaySlots([], settings, { y: p.y, m: p.m, d: p.d }, now, party).some(
    (s) => Date.parse(s.startIso) === startMs && Date.parse(s.endIso) === endMs,
  );
}

export type DaySuggestion = { date: string; count: number };

export function formatSgtDay(day: SgtDay): string {
  return `${day.y}-${String(day.m).padStart(2, "0")}-${String(day.d).padStart(2, "0")}`;
}

// ponytail: stops at the end of next month; widen it if whole months fill up.
export function daysThroughNextMonth(now: Date = new Date()): number {
  const t = sgtParts(now.getTime());
  return Math.round((Date.UTC(t.y, t.m + 1, 1) - Date.UTC(t.y, t.m - 1, t.d)) / 86_400_000);
}

export function suggestNextDays(
  busy: BusyOrOccupancy,
  settings: AppointmentSettings,
  { minSlots = 3, maxDays = 3, party = 1 }: { minSlots?: number; maxDays?: number; party?: number } = {},
  now: Date = new Date(),
): DaySuggestion[] {
  const today = sgtParts(now.getTime());
  const span = daysThroughNextMonth(now);
  const roomy: DaySuggestion[] = [];
  const any: DaySuggestion[] = [];
  for (let i = 0; i < span && roomy.length < maxDays; i++) {
    const day = addSgtDays(today.y, today.m, today.d, i);
    const count = listDaySlots(busy, settings, day, now, party).length;
    if (!count) continue;
    const hit = { date: formatSgtDay(day), count };
    if (any.length < maxDays) any.push(hit);
    if (count >= minSlots) roomy.push(hit);
  }
  return roomy.length ? roomy : any;
}

export type SgtMonth = { y: number; m: number };

export function monthOpenDays(
  busy: BusyOrOccupancy,
  settings: AppointmentSettings,
  month: SgtMonth,
  now: Date = new Date(),
  party = 1,
): DaySuggestion[] {
  const daysInMonth = new Date(Date.UTC(month.y, month.m, 0)).getUTCDate();
  const latestMs = now.getTime() + MAX_BOOKING_AHEAD_MS;
  const out: DaySuggestion[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const day = { y: month.y, m: month.m, d };
    const count = listDaySlots(busy, settings, day, now, party).filter(
      (s) => Date.parse(s.startIso) <= latestMs,
    ).length;
    if (count) out.push({ date: formatSgtDay(day), count });
  }
  return out;
}

export function offerSlots(
  busy: BusyOrOccupancy,
  settings: AppointmentSettings,
  now: Date = new Date(),
  party = 1,
): SlotOffer[] {
  const parts = sgtParts(now.getTime());
  const cursor = { y: parts.y, m: parts.m, d: parts.d };
  const out: SlotOffer[] = [];

  for (let day = 0; day <= settings.slotLookaheadDays && out.length < settings.slotOfferCount; day++) {
    const sgtDay = day === 0 ? cursor : addSgtDays(cursor.y, cursor.m, cursor.d, day);
    for (const slot of listDaySlots(busy, settings, sgtDay, now, party)) {
      out.push(slot);
      if (out.length >= settings.slotOfferCount) return out;
    }
  }
  return out;
}

export type EventGuest = {
  startIso: string;
  endIso: string;
  summary: string;
  locationAddress: string;
  locationId?: string;
  guestName: string;
  phone: string;
  email?: string;
  notes?: string[];
  readjustmentBookingId?: string;
  partySize?: number;
};

export const LOCATION_ID_PROP = "mpLocationId";

export const READJUSTMENT_BOOKING_PROP = "mpReadjustmentBookingId";

export const PARTY_SIZE_PROP = "mpPartySize";

export function partySizeOf(privateProps: Record<string, string> | undefined): number {
  const n = Number(privateProps?.[PARTY_SIZE_PROP]);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

export function partySizeLine(party: number): string {
  return `Party size: ${party} ${party === 1 ? "person" : "people"}`;
}

export type EventInsertBody = {
  summary: string;
  location: string;
  description: string;
  start: { dateTime: string; timeZone: "Asia/Singapore" };
  end: { dateTime: string; timeZone: "Asia/Singapore" };
  attendees?: Array<{ email: string; displayName?: string }>;
  extendedProperties?: { private: Record<string, string> };
};

export function buildEventInsertBody(guest: EventGuest): EventInsertBody {
  const lines = [`Name: ${guest.guestName}`, `Phone: ${guest.phone}`];
  if (guest.email) lines.push(`Email: ${guest.email}`);
  if (guest.partySize) lines.push(partySizeLine(guest.partySize));
  if (guest.notes?.length) lines.push("", ...guest.notes);

  const body: EventInsertBody = {
    summary: guest.summary,
    location: guest.locationAddress,
    description: lines.join("\n"),
    start: { dateTime: guest.startIso, timeZone: "Asia/Singapore" },
    end: { dateTime: guest.endIso, timeZone: "Asia/Singapore" },
  };
  if (guest.email) {
    body.attendees = [{ email: guest.email, displayName: guest.guestName }];
  }
  const priv: Record<string, string> = {};
  if (guest.locationId) priv[LOCATION_ID_PROP] = guest.locationId;
  if (guest.readjustmentBookingId) priv[READJUSTMENT_BOOKING_PROP] = guest.readjustmentBookingId;
  if (guest.partySize) priv[PARTY_SIZE_PROP] = String(guest.partySize);
  if (Object.keys(priv).length > 0) body.extendedProperties = { private: priv };
  return body;
}

export function formatSlotLabelSgt(startIso: string): string {
  const ms = Date.parse(startIso);
  if (!Number.isFinite(ms)) return startIso;
  const p = sgtParts(ms);
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][p.dow]!;
  const months = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  const hh = String(p.hour).padStart(2, "0");
  const mm = String(p.minute).padStart(2, "0");
  return `${weekday} ${p.d} ${months[p.m - 1]}, ${hh}:${mm}`;
}
