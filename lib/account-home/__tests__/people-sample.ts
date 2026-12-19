import type { CareTick } from "@/lib/care/schedule";
import type { HomePerson } from "../tiles";
import { NEXT_VISIT, PEOPLE, sampleData, sampleInput, sampleRead } from "./pillow-year-sample";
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
    pillows: { people: PEOPLE_FOUR, unnamed: null, names: ["Mum", "Dad", "Jamie"], namesOrderNumber: "MP-10482" },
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
