import type { SupabaseClient } from "@supabase/supabase-js";

import { readProfileAftercare } from "@/lib/aftercare/preferences";
import { listMyBookings } from "@/lib/appointments/my-bookings";
import { getAppointmentSettings } from "@/lib/appointments/settings-store";
import { loadBoughtPillows } from "@/lib/customer-pillow/load";
import { loadOwnPillows } from "@/lib/customer-pillow/own";
import { listOwnFittings } from "@/lib/fitting-import/records";
import { readBookingLocations } from "@/lib/locations";
import { readMarketingEmailState } from "@/lib/marketing-consent/consent";
import { isPartnerCustomer, readMilestoneStanding, readPendingOrders, readPointsBalance, readPointsSettings } from "@/lib/points/server";
import { profilePointsView } from "@/lib/points/settings";
import { loadReadjustmentContext } from "@/lib/readjustment/purchases";
import { loadAccountResults } from "@/lib/results/account-results";
import { getCustomerOrders } from "@/lib/shop/customer-orders";
import { loadCustomerUnits, loadSleepers } from "@/lib/sleepers/load";
import { settleProfile } from "@/lib/sleepers/profile";
import {
  complimentaryWindow,
  homeFittings,
  homeResults,
  latestOrder,
  type AccountHomeData,
  type HomePillows,
  type HomePoints,
  type PurchaseFacts,
} from "./tiles";
import { pillowOwners, whoHolds } from "./showing";
import { readVisitPoints } from "./visit-points";

export type HomeReaders = { [K in keyof AccountHomeData]: () => Promise<AccountHomeData[K]> };

type Log = (message: string, detail: unknown) => void;

const logToConsole: Log = (message, detail) => console.error(message, detail);

export async function tileRead<T>(name: string, read: () => Promise<T>, log: Log = logToConsole): Promise<T | null> {
  try {
    return await read();
  } catch (e) {
    log(`[account/home] ${name}`, e instanceof Error ? e.message : e);
    return null;
  }
}

export async function loadAccountHome(readers: HomeReaders, log: Log = logToConsole): Promise<AccountHomeData> {
  const keys = Object.keys(readers) as (keyof AccountHomeData)[];
  const values = await Promise.all(keys.map((k) => tileRead(k, readers[k] as () => Promise<unknown>, log)));
  return Object.fromEntries(keys.map((k, i) => [k, values[i] ?? null])) as AccountHomeData;
}

function once<T>(read: () => Promise<T>): () => Promise<T> {
  let started: Promise<T> | null = null;
  return () => (started ??= read());
}

async function readPurchaseFacts(admin: SupabaseClient, customerId: string): Promise<PurchaseFacts> {
  const lines = await admin
    .from("customer_purchase_lines")
    .select("order_id, order_item_id, product_type, tier, size")
    .eq("customer_id", customerId)
    .in("product_type", ["pillow", "bolster"]);
  if (lines.error) throw new Error(lines.error.message);
  const rows = (lines.data ?? []) as { order_id: string; order_item_id: string; product_type: string; tier: string | null; size: string | null }[];
  const orderIds = [...new Set(rows.map((r) => String(r.order_id)))];
  if (!orderIds.length) return { lines: [], orders: [] };
  const orders = await admin.from("orders").select("id, order_number, delivered_at").in("id", orderIds);
  if (orders.error) throw new Error(orders.error.message);
  return {
    lines: rows.map((r) => ({
      orderId: String(r.order_id),
      orderItemId: String(r.order_item_id),
      productType: r.product_type,
      tier: r.tier,
      size: r.size,
    })),
    orders: ((orders.data ?? []) as { id: string; order_number: string | null; delivered_at: string | null }[]).map((o) => ({
      id: String(o.id),
      orderNumber: o.order_number,
      deliveredAt: o.delivered_at,
    })),
  };
}

async function readUpcomingComplimentary(admin: SupabaseClient, customerId: string, now: Date): Promise<string | null> {
  const { data, error } = await admin
    .from("readjustment_bookings")
    .select("start_at")
    .eq("customer_id", customerId)
    .eq("complimentary", true)
    .eq("status", "booked")
    .gt("start_at", now.toISOString())
    .order("start_at", { ascending: true })
    .limit(1);
  if (error) throw new Error(error.message);
  return ((data ?? []) as { start_at: string }[])[0]?.start_at ?? null;
}

export function homeReaders(input: {
  admin: SupabaseClient;
  customer: { id: string; email: string };
  googleLinked: boolean;
  now?: Date;
}): HomeReaders {
  const { admin, customer, googleLinked } = input;
  const now = input.now ?? new Date();
  const pointsSettings = once(() => readPointsSettings(admin));
  const partner = once(() => isPartnerCustomer(admin, customer.id));
  const fittings = once(() => listOwnFittings(customer.id));
  const units = once(() => loadCustomerUnits(admin, customer.id));
  const pointsView = once(async () => {
    const settings = await pointsSettings();
    const view = profilePointsView(settings, now);
    return view === "off" || (await partner()) ? "off" : view;
  });

  const points = async (): Promise<HomePoints | null> => {
    const view = await pointsView();
    if (view === "off") return null;
    const settings = await pointsSettings();
    if (view === "soon") return { view, earnPerDollar: settings.earnPerDollar };
    const [balance, pending, standing] = await Promise.all([
      readPointsBalance(admin, customer.id),
      readPendingOrders(admin, customer.id),
      settings.milestones.length ? readMilestoneStanding(admin, customer.id) : null,
    ]);
    return {
      view,
      available: balance.available,
      pending,
      milestones: standing ? { ladder: settings.milestones, earned: standing.earned } : null,
    };
  };

  const pillows = async (): Promise<HomePillows> => {
    const [profile, asked, facts, bought] = await Promise.all([
      settleProfile(
        fittings()
          .catch(() => [])
          .then((f) => loadOwnPillows(admin, customer.id, f)),
        units(),
      ),
      units(),
      readPurchaseFacts(admin, customer.id),
      loadBoughtPillows(admin, customer.id),
    ]);
    if (!bought.ok) throw new Error(`Could not read the pillows: ${bought.error}`);
    const owners = pillowOwners({ sleepers: asked.sleepers, bought: bought.bought, answers: bought.answers, forOthers: bought.forOthers });
    const { people, units: held } = whoHolds(profile.cards, facts, asked.units, owners);
    const newestOrder = [...asked.orders].sort((a, b) => b.paidAt.localeCompare(a.paidAt))[0];
    return {
      people,
      units: held,
      unnamed: profile.unnamed
        ? { pillows: profile.unnamed.pillows, bolsters: profile.unnamed.bolsters, orderNumber: profile.unnamed.firstOrderNumber }
        : null,
      names: asked.sleepers.map((s) => s.name),
      namesOrderNumber: newestOrder?.orderNumber ?? null,
    };
  };

  const visitPoints = async () => {
    if ((await pointsView()) !== "live") return 0;
    return readVisitPoints(admin);
  };

  const visits = async () => {
    const [appointmentSettings, places] = await Promise.all([getAppointmentSettings(), readBookingLocations().catch(() => [])]);
    const [{ bookings }, offered] = await Promise.all([
      listMyBookings(
        { customerId: customer.id, email: customer.email },
        { settings: appointmentSettings, locationNames: new Map(places.map((p) => [p.id, p.name])), admin, now },
      ),
      tileRead("visit points", visitPoints).then((n) => n ?? 0),
    ]);
    return {
      next: bookings[0] ?? null,
      upcoming: bookings,
      readjustments: bookings.flatMap((b) =>
        b.kind === "readjustment" ? [{ on: b.startsAt, detail: b.detail, orderItemId: b.orderItemId }] : [],
      ),
      visitPoints: offered,
    };
  };

  const complimentary = async () => {
    const [context, bookedFor] = await Promise.all([
      loadReadjustmentContext(admin, customer.id, now),
      readUpcomingComplimentary(admin, customer.id, now),
    ]);
    return complimentaryWindow(context, bookedFor);
  };

  const fit = async () => {
    const [own, links, sleepers] = await Promise.all([
      fittings(),
      admin.from("customer_fittings").select("id, sleeper_id").eq("customer_id", customer.id),
      loadSleepers(admin, customer.id),
    ]);
    if (links.error) throw new Error(links.error.message);
    const sleeperOf = new Map(
      ((links.data ?? []) as { id: string; sleeper_id: string | null }[]).map((l) => [String(l.id), l.sleeper_id ?? null]),
    );
    const people = homeFittings(own, sleeperOf, new Map(sleepers.map((s) => [s.id, s.name])));
    return people.length ? { people } : null;
  };

  return {
    points,
    pillows,
    visits,
    complimentary,
    latestOrder: async () => latestOrder(await getCustomerOrders(), customer.id),
    fit,
    customisations: async () => homeResults(await loadAccountResults(admin, customer)),
    settings: async () => {
      const [aftercare, marketing] = await Promise.all([
        tileRead("aftercare", () => readProfileAftercare(admin, customer.id)),
        tileRead("marketing email", () => readMarketingEmailState(admin, customer.id)),
      ]);
      return { googleLinked, aftercare, marketing };
    },
  };
}
