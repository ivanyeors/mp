import { NextResponse } from "next/server";
import { loadOccupancy } from "@/lib/appointments/book-slot";
import type { VisitKind } from "@/lib/appointments/home-visit";
import { findOwnedBooking } from "@/lib/appointments/reschedule";
import {
  APPOINTMENT_SETTING_KEYS,
  parseAppointmentSettings,
  type AppointmentSettings,
} from "@/lib/appointments/settings";
import {
  MAX_PARTY_SIZE,
  addSgtDays,
  daysThroughNextMonth,
  listHomeVisitDaySlots,
  listDaySlots,
  monthOpenDays,
  sgtLocalToUtcMs,
  sgtParts,
  suggestNextDays,
  type SgtDay,
} from "@/lib/appointments/slots";
import { linkCustomerToAuthUser } from "@/lib/auth/customer-identity";
import { getAuthUser } from "@/lib/auth/user";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SlotAsk = { party: number; excludeEventId?: string };

async function occupancyFrom(from: SgtDay, days: number, settings: AppointmentSettings, ask: SlotAsk) {
  const end = addSgtDays(from.y, from.m, from.d, days);
  const fromIso = new Date(sgtLocalToUtcMs(from.y, from.m, from.d, 0, 0)).toISOString();
  const toIso = new Date(sgtLocalToUtcMs(end.y, end.m, end.d, 0, 0)).toISOString();
  return loadOccupancy(fromIso, toIso, settings, { excludeEventId: ask.excludeEventId });
}

async function suggestions(settings: AppointmentSettings, ask: SlotAsk, visit: VisitKind) {
  const now = new Date();
  const p = sgtParts(now.getTime());
  const occ = await occupancyFrom({ y: p.y, m: p.m, d: p.d }, daysThroughNextMonth(now), settings, ask);
  return suggestNextDays(occ, settings, { party: ask.party, visit }, now);
}

async function ownBookingAsk(eventId: string, settings: AppointmentSettings): Promise<SlotAsk | null> {
  const user = await getAuthUser();
  if (!user?.email) return null;
  const customer = await linkCustomerToAuthUser(user);
  const owner = { customerId: customer.id, email: customer.email || user.email };
  const owned = await findOwnedBooking(eventId, owner, settings);
  return owned ? { party: owned.event.partySize, excludeEventId: owned.event.id } : null;
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const date = searchParams.get("date");
  const month = searchParams.get("month");
  const dm = date && /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const mm = !dm && month && /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!dm && !mm) {
    return NextResponse.json({ error: "date=YYYY-MM-DD or month=YYYY-MM required" }, { status: 400 });
  }
  const partyParam = searchParams.get("party") ?? "1";
  const party = Number(partyParam);
  if (!/^\d+$/.test(partyParam) || party < 1 || party > MAX_PARTY_SIZE) {
    return NextResponse.json({ error: `party must be 1 to ${MAX_PARTY_SIZE}` }, { status: 400 });
  }
  const visit = searchParams.get("visit") ?? "studio";
  if (visit !== "studio" && visit !== "home") {
    return NextResponse.json({ error: "visit must be studio or home" }, { status: 400 });
  }

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("site_settings")
    .select("key, value")
    .in("key", [...APPOINTMENT_SETTING_KEYS]);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const stored: Record<string, string> = {};
  for (const row of data ?? []) stored[row.key] = row.value;
  const settings = parseAppointmentSettings(stored);

  if (visit === "home" && !settings.homeVisitsEnabled) {
    return NextResponse.json(mm ? { ok: true, days: [] } : { ok: true, slots: [], suggestions: [] });
  }

  try {
    const exclude = searchParams.get("exclude");
    const ask = exclude ? await ownBookingAsk(exclude, settings) : { party };
    if (!ask) return NextResponse.json({ error: "Booking not found" }, { status: 404 });

    if (mm) {
      const m = { y: Number(mm[1]), m: Number(mm[2]) };
      const daysInMonth = new Date(Date.UTC(m.y, m.m, 0)).getUTCDate();
      const occ = await occupancyFrom({ ...m, d: 1 }, daysInMonth, settings, ask);
      return NextResponse.json({ ok: true, days: monthOpenDays(occ, settings, m, new Date(), ask.party, visit) });
    }
    const day = { y: Number(dm![1]), m: Number(dm![2]), d: Number(dm![3]) };
    const occ = await occupancyFrom(day, 1, settings, ask);
    const slots = (visit === "home" ? listHomeVisitDaySlots : listDaySlots)(occ, settings, day, new Date(), ask.party);
    return NextResponse.json({
      ok: true,
      slots,
      suggestions: slots.length ? [] : await suggestions(settings, ask, visit).catch(() => []),
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Slot lookup failed" },
      { status: 502 },
    );
  }
}
