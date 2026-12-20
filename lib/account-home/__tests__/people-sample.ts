import type { CareTick } from "@/lib/care/schedule";
import type { MyBooking } from "@/lib/appointments/my-bookings";
import type { HomePerson, HomeUnit } from "../tiles";
import { NEXT_VISIT, PEOPLE, cardUnits, sampleData, sampleInput, sampleRead } from "./pillow-year-sample";
import type { PillowYearInput, PillowYearRead } from "../pillow-year";

const [you, mum] = PEOPLE as [HomePerson, HomePerson, HomePerson];

export const PEOPLE_FOUR: HomePerson[] = [
  you,
  mum,
  { key: "s-dad", name: "Dad", pillow: { ...you.pillow!, orderItemId: "i-dad" }, bolsters: [] },
  { key: "s-jamie", name: "Jamie", pillow: null, bolsters: [{ key: "i-bolster#1", arrivedOn: "2026-11-20", orderNumber: "MP-10482" }] },
];

const TICKS_FOUR: CareTick[] = [
  { task: "sheets", dueOn: "2026-11-20", pillows: 1, points: 1 },
  { task: "case", dueOn: "2026-11-20", pillows: 1, points: 2 },
  { task: "sheets", dueOn: "2026-11-27", pillows: 3, points: 3 },
  { task: "sheets", dueOn: "2026-12-04", pillows: 3, points: 3 },
];

const DAD_VISIT = { ...NEXT_VISIT, eventId: "e-dad", startsAt: "2027-01-08T02:00:00Z", endsAt: "2027-01-08T02:30:00Z", orderItemId: "i-dad" };

export function peopleRead(): PillowYearRead {
  const base = sampleRead();
  return sampleRead({
    pillows: [
      ...base.pillows,
      { start: "delivered", orderId: "o-new", orderItemId: "i-dad", unit: 1, tier: "premium", arrivedOn: "2026-11-20", deliveredOn: "2026-11-20", person: { sleeperId: "s-dad" } },
    ],
    ticks: TICKS_FOUR,
  });
}

export function peopleData(): ReturnType<typeof sampleData> {
  return sampleData({
    pillows: { people: PEOPLE_FOUR, units: cardUnits(PEOPLE_FOUR), unnamed: null, names: ["Mum", "Dad", "Jamie"], namesOrderNumber: "MP-10482" },
    visits: {
      next: NEXT_VISIT,
      upcoming: [NEXT_VISIT, DAD_VISIT],
      readjustments: [
        { on: NEXT_VISIT.startsAt, detail: NEXT_VISIT.detail, orderItemId: NEXT_VISIT.orderItemId },
        { on: DAD_VISIT.startsAt, detail: DAD_VISIT.detail, orderItemId: DAD_VISIT.orderItemId },
      ],
      visitPoints: 50,
    },
  });
}

export function peopleInput(): PillowYearInput {
  return sampleInput(peopleRead(), peopleData());
}

const unitOf = (orderItemId: string, unit: number, person: string | null, tier: HomeUnit["tier"] = "premium"): HomeUnit => ({
  orderItemId,
  unit,
  productType: "pillow",
  tier,
  person,
});

const later = (booking: MyBooking, eventId: string, startsAt: string, orderItemId: string, detail = booking.detail): MyBooking => ({
  ...booking,
  eventId,
  detail,
  startsAt,
  endsAt: new Date(Date.parse(startsAt) + 30 * 60_000).toISOString(),
  orderItemId,
});

const booked = (bookings: readonly MyBooking[]): NonNullable<ReturnType<typeof sampleData>["visits"]> => ({
  next: bookings[0] ?? null,
  upcoming: [...bookings],
  readjustments: bookings.map((b) => ({ on: b.startsAt, detail: b.detail, orderItemId: b.orderItemId })),
  visitPoints: 50,
});

export const MUM_VISIT = later(NEXT_VISIT, "e-mum", "2027-01-08T05:00:00Z", "i-basic", "Basic Mpillow · Size S");

export const MUM_LINKED: HomePerson = {
  key: "s-mum",
  name: "Mum",
  pillow: {
    view: { ...mum.pillow!.view, source: "linked", orderNumber: null, readjusted: true },
    product: "Mpillow",
    tier: null,
    arrivedOn: null,
    orderNumber: null,
    orderItemId: null,
  },
  bolsters: [],
};

export function linkedMum(): { read: PillowYearRead; data: ReturnType<typeof sampleData> } {
  const base = peopleRead();
  const read: PillowYearRead = {
    ...base,
    attended: [{ id: "v-mum", on: "2026-12-01", product: "Basic Mpillow · Size S", orderItemId: "i-basic" }],
    reviews: {
      ...base.reviews!,
      products: base.reviews!.products.map((p) => (p.slug === "mpillow-basic" ? { ...p, state: "none" as const, reviewId: null, reviewedAt: null } : p)),
    },
  };
  const data = peopleData();
  return {
    read,
    data: {
      ...data,
      pillows: { ...data.pillows!, people: PEOPLE_FOUR.map((p) => (p.key === "s-mum" ? MUM_LINKED : p)), units: cardUnits(PEOPLE_FOUR) },
      visits: booked([NEXT_VISIT, MUM_VISIT, DAD_VISIT]),
    },
  };
}

export const DAD_OTHER_LINE = later(NEXT_VISIT, "e-dad-s", "2027-01-12T02:00:00Z", "i-dad-s", "Basic Mpillow · Size S");

export function dadTwoLines(): { read: PillowYearRead; data: ReturnType<typeof sampleData> } {
  const base = peopleRead();
  const data = peopleData();
  return {
    read: {
      ...base,
      pillows: [
        ...base.pillows,
        { start: "delivered", orderId: "o-dad-s", orderItemId: "i-dad-s", unit: 1, tier: "basic", arrivedOn: "2026-12-04", deliveredOn: "2026-12-04", person: { sleeperId: "s-dad" } },
      ],
    },
    data: {
      ...data,
      pillows: { ...data.pillows!, units: [...cardUnits(PEOPLE_FOUR), unitOf("i-dad-s", 1, "s-dad", "basic")] },
      visits: booked([NEXT_VISIT, DAD_OTHER_LINE]),
    },
  };
}

export function sharedLine(first: "holder" | "s-dad"): { read: PillowYearRead; data: ReturnType<typeof sampleData> } {
  const second = first === "holder" ? "s-dad" : "holder";
  const sleeper = (key: string) => ({ sleeperId: key === "holder" ? null : key });
  const base = peopleRead();
  const data = peopleData();
  const people = PEOPLE_FOUR.map((p) => (p.key === "s-dad" ? { ...p, pillow: { ...p.pillow!, orderItemId: "i-premium" } } : p));
  return {
    read: {
      ...base,
      pillows: [
        ...base.pillows.filter((p) => p.orderItemId === "i-basic"),
        { start: "delivered", orderId: "o-new", orderItemId: "i-premium", unit: 2, tier: "premium", arrivedOn: "2026-11-20", deliveredOn: "2026-11-20", person: sleeper(second) },
        { start: "delivered", orderId: "o-new", orderItemId: "i-premium", unit: 1, tier: "premium", arrivedOn: "2026-11-20", deliveredOn: "2026-11-20", person: sleeper(first) },
      ],
    },
    data: {
      ...data,
      pillows: {
        ...data.pillows!,
        people,
        units: [
          unitOf("i-premium", 2, second),
          unitOf("i-premium", 1, first),
          ...cardUnits(PEOPLE_FOUR).filter((u) => u.orderItemId === "i-basic" || u.productType === "bolster"),
        ],
      },
      visits: booked([NEXT_VISIT]),
      complimentary: { ...data.complimentary!, bookedFor: null },
    },
  };
}
