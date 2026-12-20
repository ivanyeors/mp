import type { MyBooking } from "@/lib/appointments/my-bookings";
import { pillowSizeKey } from "@/lib/customer-pillow/match";
import type { OwnPillowView } from "@/lib/customer-pillow/view";
import { FITTING_MEASUREMENTS, type FittingAnswersView } from "@/lib/fitting-import/view";
import type { MarketingEmailState } from "@/lib/marketing-consent/state";
import type { PointsMilestone } from "@/lib/points/milestones";
import type { PendingOrderPoints } from "@/lib/points/server";
import { addDays, sgtDate } from "@/lib/readjustment/eligibility";
import { classifyOrderLine, purchaseLabel, type OrderLineRow, type ReadjustmentContext } from "@/lib/readjustment/purchases";
import type { AccountResults } from "@/lib/results/account-results";
import type { ProfilePersonCard } from "@/lib/sleepers/profile";
import type { OrderStatus } from "@/lib/types/ecommerce";
import { addYears, daysFrom } from "./dates";

export const WARRANTY_YEARS = 10;

export type HomePoints =
  | {
      view: "live";
      available: number;
      pending: PendingOrderPoints[];
      milestones: { ladder: PointsMilestone[]; earned: number } | null;
    }
  | { view: "soon"; earnPerDollar: number };

export type PillowTier = "basic" | "premium";

export type HomePillow = {
  view: OwnPillowView;
  product: string;
  tier: PillowTier | null;
  arrivedOn: string | null;
  orderNumber: string | null;
  orderItemId: string | null;
};

export type HomeBolster = { key: string; arrivedOn: string | null; orderNumber: string | null };

export type HomePerson = { key: string; name: string | null; pillow: HomePillow | null; bolsters: HomeBolster[] };

export type HomeUnit = { orderItemId: string; unit: number; productType: "pillow" | "bolster"; tier: PillowTier | null; person: string | null };

export type HomePillows = {
  people: HomePerson[];
  units: HomeUnit[];
  unnamed: { pillows: number; bolsters: number; orderNumber: string } | null;
  names: string[];
  namesOrderNumber: string | null;
};

export type BookedReadjustment = { on: string; detail: string | null; orderItemId: string | null };

export type HomeVisits = { next: MyBooking | null; upcoming: MyBooking[]; readjustments: BookedReadjustment[]; visitPoints: number };

export type HomeComplimentary = {
  orderItemId: string | null;
  product: string;
  freeUntil: string;
  daysLeft: number;
  windowDays: number;
  freeVisits: number;
  bookedFor: string | null;
};

export type OrderStage = "confirmed" | "processing" | "shipped" | "delivered";

export type HomeOrder = {
  number: string;
  stage: OrderStage;
  lines: string[];
  paidAt: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
};

export type HomeMeasurement = { letter: string; label: string; icon: string; inches: number | null };

export type HomeFitting = {
  key: string;
  name: string | null;
  fittedAt: string;
  servicedBy: string | null;
  size: string | null;
  measurements: HomeMeasurement[];
};

export type HomeFit = { people: HomeFitting[] };

export type HomeResult = {
  id: string;
  title: string;
  forWhom: string | null;
  draft: boolean;
  state: string;
  createdAt: string;
  hasStatusPage: boolean;
};

export type HomeCustomisations = { results: HomeResult[]; more: boolean };

export type HomeSettings = {
  googleLinked: boolean;
  aftercare: { email: boolean; whatsapp: boolean; phone: string | null } | null;
  marketing: MarketingEmailState | null;
};

export type AccountHomeData = {
  points: HomePoints | null;
  pillows: HomePillows | null;
  visits: HomeVisits | null;
  complimentary: HomeComplimentary | null;
  latestOrder: HomeOrder | null;
  fit: HomeFit | null;
  customisations: HomeCustomisations | null;
  settings: HomeSettings | null;
};

export type PurchaseFacts = {
  lines: { orderId: string; orderItemId: string; productType: string; tier: string | null; size: string | null }[];
  orders: { id: string; orderNumber: string | null; deliveredAt: string | null }[];
};

export type HeldUnit = { orderItemId: string; unit: number; productType: string; heldBy: string | null };

export function pillowProduct(tier: string | null): string {
  return tier === "premium" ? "Premium Mpillow" : tier === "basic" ? "Basic Mpillow" : "Mpillow";
}

export const asTier = (v: string | null): PillowTier | null => (v === "basic" || v === "premium" ? v : null);

export function homePeople(cards: readonly ProfilePersonCard[], facts: PurchaseFacts, units: readonly HomeUnit[] = []): HomePerson[] {
  const orderById = new Map(facts.orders.map((o) => [o.id, o]));
  const pillowLines = facts.lines.filter((l) => l.productType === "pillow");
  const orderByNumber = new Map(facts.orders.flatMap((o) => (o.orderNumber ? [[o.orderNumber, o] as const] : [])));
  const lineByItem = new Map(facts.lines.map((l) => [l.orderItemId, l]));
  const arrived = (order: { deliveredAt: string | null } | undefined) => (order?.deliveredAt ? sgtDate(order.deliveredAt) : null);

  return cards.map((card) => {
    let pillow: HomePillow | null = null;
    if (card.pillow) {
      const size = card.pillow.size;
      const theirs = new Set(units.filter((u) => u.productType === "pillow" && u.person === card.key).map((u) => u.orderItemId));
      const fromOrder = card.pillow.source === "order" && card.pillow.orderNumber ? orderByNumber.get(card.pillow.orderNumber) : undefined;
      let line: PurchaseFacts["lines"][number] | undefined;
      if (fromOrder) {
        const lines = pillowLines.filter((l) => l.orderId === fromOrder.id);
        line =
          lines.find((l) => theirs.has(l.orderItemId) && l.size === size) ??
          lines.find((l) => theirs.has(l.orderItemId)) ??
          lines.find((l) => l.size === size) ??
          lines[0];
      } else {
        const delivered = pillowLines.filter(
          (l) => theirs.has(l.orderItemId) && arrived(orderById.get(l.orderId)) !== null && (size === null || pillowSizeKey(l.size) === size),
        );
        line = new Set(delivered.map((l) => l.orderItemId)).size === 1 ? delivered[0] : undefined;
      }
      const order = fromOrder ?? (line ? orderById.get(line.orderId) : undefined);
      const tier = asTier(line?.tier ?? null);
      pillow = {
        view: card.pillow,
        product: pillowProduct(tier),
        tier,
        arrivedOn: arrived(order),
        orderNumber: order?.orderNumber ?? null,
        orderItemId: line?.orderItemId ?? null,
      };
    }
    const bolsters = card.bolsters.map((b) => {
      const line = lineByItem.get(b.key.split("#")[0] ?? "");
      const order = line ? orderById.get(line.orderId) : undefined;
      return { key: b.key, arrivedOn: arrived(order), orderNumber: b.orderNumber };
    });
    return { key: card.key, name: card.name, pillow, bolsters };
  });
}

export function lineHolder(units: readonly HomeUnit[], orderItemId: string | null): string | null {
  if (!orderItemId) return null;
  const held = units.filter((u) => u.orderItemId === orderItemId && u.person !== null).sort((a, b) => a.unit - b.unit);
  return held[0]?.person ?? null;
}

export function readjustmentsBooked(
  people: readonly HomePerson[],
  units: readonly HomeUnit[],
  bookings: readonly BookedReadjustment[],
): Record<string, string | null> {
  const booked: Record<string, string | null> = Object.fromEntries(people.map((p) => [p.key, null]));
  for (const b of [...bookings].sort((x, y) => x.on.localeCompare(y.on))) {
    const who = lineHolder(units, b.orderItemId);
    if (who !== null && booked[who] === null) booked[who] = b.on;
  }
  return booked;
}

export type FillingsWarranty = { key: string; product: string; name: string | null; arrivedOn: string; until: string };

export function fillingsWarranties(people: readonly HomePerson[]): FillingsWarranty[] {
  const covered = people.flatMap((p) => [
    ...(p.pillow?.tier === "premium" && p.pillow.arrivedOn
      ? [{ key: p.key, product: p.pillow.product, name: p.name, arrivedOn: p.pillow.arrivedOn }]
      : []),
    ...p.bolsters.flatMap((b) => (b.arrivedOn ? [{ key: p.key, product: "Mbolster", name: p.name, arrivedOn: b.arrivedOn }] : [])),
  ]);
  return covered
    .map((c) => ({ ...c, until: addYears(c.arrivedOn, WARRANTY_YEARS) }))
    .sort((a, b) => b.arrivedOn.localeCompare(a.arrivedOn));
}

export function complimentaryWindow(
  context: ReadjustmentContext,
  bookedFor: string | null,
): HomeComplimentary | null {
  const { purchases, policy, today } = context;
  const shape = (p: (typeof purchases)[number], freeUntil: string, booked: string | null): HomeComplimentary => ({
    orderItemId: p.orderItemId,
    product: pillowProduct(p.tier),
    freeUntil,
    daysLeft: daysFrom(today, freeUntil),
    windowDays: policy.freeWindowDays,
    freeVisits: policy.freeVisits,
    bookedFor: booked,
  });
  const open = purchases.find((p) => p.quote.complimentary);
  if (open && open.quote.complimentary) return shape(open, open.quote.freeUntil, null);
  if (!bookedFor) return null;
  const used = purchases.find(
    (p) =>
      !p.quote.complimentary &&
      p.quote.reason === "free_visit_used" &&
      p.paidAt !== null &&
      today <= addDays(sgtDate(p.paidAt), policy.freeWindowDays),
  );
  return used?.paidAt ? shape(used, addDays(sgtDate(used.paidAt), policy.freeWindowDays), bookedFor) : null;
}

type OrderForHome = {
  customer_id: string | null;
  order_number: string;
  status: OrderStatus;
  paid_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  created_at: string;
  items?: { id: string; kind?: string | null; quantity: number; product_title: string; customization_snapshot?: object | null }[];
};

function orderStage(order: Pick<OrderForHome, "status" | "shipped_at" | "delivered_at">): OrderStage | null {
  switch (order.status) {
    case "confirmed":
    case "processing":
    case "shipped":
    case "delivered":
      return order.status;
    case "partially_refunded":
      return order.delivered_at ? "delivered" : order.shipped_at ? "shipped" : "confirmed";
    default:
      return null;
  }
}

export function latestOrder(orders: readonly OrderForHome[], customerId: string): HomeOrder | null {
  const shown = orders
    .filter((o) => o.customer_id === customerId)
    .flatMap((o) => {
      const stage = orderStage(o);
      return stage ? [{ order: o, stage }] : [];
    })
    .sort((a, b) => b.order.created_at.localeCompare(a.order.created_at));
  const newest = shown[0];
  if (!newest) return null;
  const { order, stage } = newest;
  const lines = (order.items ?? [])
    .filter((i) => i.kind !== "service")
    .map((i) => {
      const line: OrderLineRow = {
        id: i.id,
        kind: i.kind ?? null,
        quantity: i.quantity,
        product_title: i.product_title,
        variant_title: null,
        image_url: null,
        customization_snapshot: (i.customization_snapshot ?? null) as Record<string, unknown> | null,
      };
      const c = classifyOrderLine(line, new Map());
      return c ? purchaseLabel(c) : i.product_title;
    });
  return {
    number: order.order_number,
    stage,
    lines,
    paidAt: order.paid_at,
    shippedAt: order.shipped_at,
    deliveredAt: order.delivered_at,
  };
}

export function homeFittings(
  fittings: readonly FittingAnswersView[],
  sleeperOf: ReadonlyMap<string, string | null>,
  names: ReadonlyMap<string, string>,
): HomeFitting[] {
  const latest = new Map<string, FittingAnswersView>();
  for (const f of [...fittings].sort((a, b) => b.fittedAt.localeCompare(a.fittedAt))) {
    const key = sleeperOf.get(f.id) ?? "holder";
    if (!latest.has(key)) latest.set(key, f);
  }
  return [...latest.entries()]
    .sort(([a], [b]) => (a === "holder" ? -1 : b === "holder" ? 1 : 0))
    .map(([key, f]) => ({
      key,
      name: key === "holder" ? null : (names.get(key) ?? null),
      fittedAt: f.fittedAt,
      servicedBy: f.servicedBy,
      size: f.recommendedSize,
      measurements: FITTING_MEASUREMENTS.map((m) => ({ letter: m.letter, label: m.label, icon: m.icon, inches: f[m.key] })),
    }));
}

const RESULT_PRODUCT: Record<string, string> = {
  "Mpillow Premium": "Premium Mpillow",
  "Mpillow Basic": "Basic Mpillow",
};

const RESULT_STATE: Record<string, string> = {
  "Not finished": "Draft",
  Expired: "Closed",
};

export function resultState(title: string): string {
  return RESULT_STATE[title] ?? title;
}

export const RESULTS_ON_HOME = 3;

export function homeResults(results: AccountResults): HomeCustomisations {
  const all = results.people.flatMap((person) =>
    person.results.map((r) => {
      const product = RESULT_PRODUCT[r.product] ?? r.product;
      const fit = r.fit?.replace(/^Length: (\w)/, (_, c: string) => c.toUpperCase());
      return {
        id: r.id,
        title: fit ? `${product} · ${fit}` : product,
        forWhom: person.key === "holder" ? null : person.heading,
        draft: !r.hasStatusPage,
        state: resultState(r.status),
        createdAt: r.createdAt,
        hasStatusPage: r.hasStatusPage,
      };
    }),
  );
  const newest = all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { results: newest.slice(0, RESULTS_ON_HOME), more: newest.length > RESULTS_ON_HOME || results.olderNotShown };
}
