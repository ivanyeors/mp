import type { MyBooking } from "@/lib/appointments/my-bookings";
import type { CareTick } from "@/lib/care/schedule";
import type { OwnPillowView } from "@/lib/customer-pillow/view";
import type { ActivityEntry } from "@/lib/points/activity";
import { addDays } from "@/lib/care/schedule";
import { pillowYearInput, type EarnAmounts, type PillowYearInput, type PillowYearRead, type YearLinks } from "../pillow-year";
import type { AccountHomeData, HomePerson, HomeUnit } from "../tiles";

export const TODAY = "2026-12-18";

export const AMOUNTS: EarnAmounts = {
  careSheets: 1,
  careCase: 2,
  careWhole: 5,
  careMonth: 5,
  sleepNight: 1,
  visit: 50,
  review: 100,
  googleReview: 50,
  namePillow: 10,
};

export const LINKS: YearLinks = {
  sleepLog: "#sleep-log",
  bookings: "/en-sg/account/bookings",
  book: "/en-sg/appointments?type=readjustment",
  shop: "/en-sg/shop",
  review: (path) => `/en-sg${path}#write-review`,
};

const view: OwnPillowView = {
  source: "order",
  size: "M",
  name: "Type-8a",
  orderNumber: "MP-10482",
  date: "2026-11-14",
  readjusted: false,
  placements: [],
  items: [],
  colorOverrides: [],
  dimensionOverrides: undefined,
};

export const PEOPLE: HomePerson[] = [
  { key: "holder", name: null, pillow: { view, product: "Premium Mpillow", tier: "premium", arrivedOn: "2026-11-20", orderNumber: "MP-10482", orderItemId: "i-premium" }, bolsters: [] },
  {
    key: "s-mum",
    name: "Mum",
    pillow: { view: { ...view, size: "S", orderNumber: "MP-10217" }, product: "Basic Mpillow", tier: "basic", arrivedOn: "2026-08-18", orderNumber: "MP-10217", orderItemId: "i-basic" },
    bolsters: [],
  },
  { key: "s-dad", name: "Dad", pillow: null, bolsters: [{ key: "i-bolster#1", arrivedOn: "2026-11-20", orderNumber: "MP-10482" }] },
];

export function cardUnits(people: readonly HomePerson[]): HomeUnit[] {
  return people.flatMap((p): HomeUnit[] => [
    ...(p.pillow?.orderItemId ? [{ orderItemId: p.pillow.orderItemId, unit: 1, productType: "pillow" as const, tier: p.pillow.tier, person: p.key }] : []),
    ...p.bolsters.map((b) => ({
      orderItemId: b.key.split("#")[0]!,
      unit: Number(b.key.split("#")[1] ?? 1),
      productType: "bolster" as const,
      tier: null,
      person: p.key,
    })),
  ]);
}

export const TICKS: CareTick[] = [
  { task: "sheets", dueOn: "2026-11-20", pillows: 1, points: 1 },
  { task: "case", dueOn: "2026-11-20", pillows: 1, points: 2 },
  { task: "sheets", dueOn: "2026-11-27", pillows: 2, points: 2 },
  { task: "sheets", dueOn: "2026-12-04", pillows: 2, points: 2 },
];

const at = (day: string, time = "20:00") => new Date(`${day}T${time}:00+08:00`).toISOString();

export const NIGHTS: string[] = Array.from({ length: 23 }, (_, i) => addDays("2026-11-24", i));

export const HISTORY: ActivityEntry[] = [
  ...TICKS.map((t, i): ActivityEntry => ({
    id: `care-${i}`,
    kind: "care_done",
    points: t.points,
    activityKey: `${t.task}:${t.dueOn}`,
    note: null,
    createdAt: at(t.dueOn),
  })),
  { id: "month-nov", kind: "care_month", points: 5, activityKey: "2026-11", note: null, createdAt: at("2026-11-27", "20:01") },
  ...NIGHTS.map((night, i): ActivityEntry => ({
    id: `sleep-${i}`,
    kind: "sleep_logged",
    points: 1,
    activityKey: night,
    note: null,
    createdAt: at(addDays(night, 1), "07:30"),
  })),
];

export const NEXT_VISIT: MyBooking = {
  eventId: "e1",
  kind: "readjustment",
  title: "Re-adjustment",
  detail: "Premium Mpillow · Size M",
  startsAt: "2027-01-05T06:30:00Z",
  endsAt: "2027-01-05T07:00:00Z",
  locationId: null,
  locationName: "Mpillow Studio",
  partySize: 1,
  visit: "studio",
  changeable: true,
  feeDueAtVisit: null,
  orderItemId: "i-premium",
};

export function sampleRead(over: Partial<PillowYearRead> = {}): PillowYearRead {
  return {
    today: TODAY,
    washDay: 5,
    washDaySetOn: null,
    pillows: [
      { start: "delivered", orderId: "o-old", orderItemId: "i-basic", unit: 1, tier: "basic", arrivedOn: "2026-08-18", deliveredOn: "2026-08-18", person: { sleeperId: "s-mum" } },
      { start: "delivered", orderId: "o-new", orderItemId: "i-premium", unit: 1, tier: "premium", arrivedOn: "2026-11-20", deliveredOn: "2026-11-20", person: { sleeperId: null } },
    ],
    ticks: TICKS,
    amounts: AMOUNTS,
    history: HISTORY,
    nights: NIGHTS,
    reviews: {
      products: [
        { slug: "mpillow-premium", productId: "p-premium", path: "/mpillow-premium", state: "none", reviewId: null, reviewedAt: null, verified: false, pointsPaid: false, pointsEarned: 0 },
        { slug: "mpillow-basic", productId: "p-basic", path: "/mpillow-basic", state: "pending", reviewId: "r1", reviewedAt: at("2026-12-16", "21:10"), verified: false, pointsPaid: false, pointsEarned: 0 },
        { slug: "mbolster", productId: "p-bolster", path: "/bolster", state: "none", reviewId: null, reviewedAt: null, verified: false, pointsPaid: false, pointsEarned: 0 },
      ],
      google: { claimed: false, claimedAt: null, paid: false },
    },
    attended: [],
    delivered: [],
    checkup: { months: 12, fee: "S$30" },
    ...over,
  };
}

export function sampleData(over: Partial<AccountHomeData> = {}): Pick<AccountHomeData, "points" | "visits" | "pillows" | "complimentary"> {
  return {
    points: {
      view: "live",
      available: 344,
      pending: [{ orderId: "o-new", orderNumber: "MP-10482", points: 660, releaseAt: "2026-12-20T07:00:00Z" }],
      milestones: null,
    },
    visits: {
      next: NEXT_VISIT,
      upcoming: [NEXT_VISIT],
      readjustments: [{ on: NEXT_VISIT.startsAt, detail: NEXT_VISIT.detail, orderItemId: NEXT_VISIT.orderItemId }],
      visitPoints: 50,
    },
    pillows: { people: PEOPLE, units: cardUnits(PEOPLE), unnamed: null, names: ["Mum", "Dad"], namesOrderNumber: "MP-10482" },
    complimentary: { product: "Premium Mpillow", freeUntil: "2027-01-19", daysLeft: 32, windowDays: 60, freeVisits: 1, bookedFor: "2027-01-05T06:30:00Z", orderItemId: "i-premium" },
    ...over,
  };
}

export function sampleInput(read: PillowYearRead = sampleRead(), data = sampleData()): PillowYearInput {
  return pillowYearInput(read, data, LINKS);
}
