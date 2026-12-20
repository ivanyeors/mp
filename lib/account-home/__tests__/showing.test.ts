import { describe, expect, it } from "vitest";
import { buildPillowYear, personWashes, type PillowYear, type YearRow } from "../pillow-year";
import { bolstersOnly, byShowing, homeUnits, narrowYear, nothingOn, pillowOwners, showingChips, type Showing } from "../showing";
import { lineHolder, readjustmentsBooked, type HomePerson } from "../tiles";
import { DAD_OTHER_LINE, MUM_VISIT, PEOPLE_FOUR, dadTwoLines, giftPillow, linkedMum, peopleData, peopleInput, peopleRead, sharedLine } from "./people-sample";
import { NEXT_VISIT, sampleInput } from "./pillow-year-sample";

const rowsOf = (year: PillowYear): YearRow[] => [...year.earlier, ...year.past, ...year.today, ...year.upcoming, ...year.later];
const keys = (year: PillowYear) => rowsOf(year).map((r) => r.key);

const year = buildPillowYear(peopleInput());
const at = (showing: Showing) => narrowYear(year, showing);

const WASHES_YOU_MUM_DAD = [
  "tick:sheets:2026-11-27",
  "tick:sheets:2026-12-04",
  "wash:sheets:2026-12-18",
  "wash:case:2026-12-18",
  "wash:sheets:2026-12-25",
  "wash:sheets:2027-01-01",
  "wash:whole:2027-08-20",
];

describe("narrowing the page to one person, on the four-person sample", () => {
  it("keeps every row with Everyone, the account's own rows included", () => {
    expect(keys(at(null))).toEqual(expect.arrayContaining(["month:2026-11", "release:MP-10482"]));
    expect(keys(at(null))).toHaveLength(20);
    expect(at(null).counts.all).toBe(14);
    expect(at(null)).toBe(year);
  });

  it("keeps for each person only the rows tagged with them", () => {
    expect(keys(at("holder")).sort()).toEqual(
      [...WASHES_YOU_MUM_DAD, "sleep:2026-11-24", "sleep:2026-12-12", "log-sleep", "write-review:p-premium", "booking:e1", "checkup:2027-11-20"].sort(),
    );
    expect(keys(at("s-mum")).sort()).toEqual([...WASHES_YOU_MUM_DAD, "tick:sheets:2026-11-20", "tick:case:2026-11-20", "review:p-basic"].sort());
    expect(keys(at("s-dad")).sort()).toEqual([...WASHES_YOU_MUM_DAD, "write-review:p-premium", "booking:e-dad", "checkup:2027-11-20"].sort());
    expect(keys(at("s-jamie"))).toEqual(["write-review:p-bolster"]);
  });

  it("counts the timeline rows (earlier activities aside) for each person", () => {
    expect([null, "holder", "s-mum", "s-dad", "s-jamie"].map((s) => at(s).counts.all)).toEqual([14, 10, 6, 8, 1]);
    expect([null, "holder", "s-mum", "s-dad", "s-jamie"].map((s) => at(s).today.length)).toEqual([5, 4, 2, 3, 1]);
  });

  it("tags a wash to every person whose pillow it covers, and names them all", () => {
    const sheets = year.today.find((r) => r.key === "wash:sheets:2026-12-18")!;
    expect(sheets.people).toEqual(["holder", "s-mum", "s-dad"]);
    expect(sheets.meta).toBe("You, Mum and Dad · weekly");
    expect(year.earlier.find((r) => r.key === "tick:sheets:2026-11-20")).toMatchObject({ people: ["s-mum"], meta: "Mum's pillow" });
  });

  it("tags a review prompt to every person with that product, and a visit to the person whose pillow it is for", () => {
    expect(year.today.find((r) => r.key === "write-review:p-premium")?.people).toEqual(["holder", "s-dad"]);
    expect(year.today.find((r) => r.key === "write-review:p-bolster")?.people).toEqual(["s-jamie"]);
    expect(year.upcoming.find((r) => r.key === "booking:e1")?.people).toEqual(["holder"]);
    expect(year.upcoming.find((r) => r.key === "booking:e-dad")?.people).toEqual(["s-dad"]);
  });

  it("gives a person with only an Mbolster no care rows and nothing up next", () => {
    expect(rowsOf(at("s-jamie")).some((r) => r.filter === "care")).toBe(false);
    expect(at("s-jamie").upNext).toBeNull();
    expect(at("s-jamie").counts.care).toBe(0);
  });

  it("takes Up next from that person's own rows, and the points stay what the tick pays the whole account", () => {
    expect(at("s-mum").upNext).toMatchObject({ key: "wash:sheets:2026-12-18", points: { points: 3, note: "to earn" } });
    expect(at("s-dad").upNextRows.map((r) => r.key)).toEqual(["wash:sheets:2026-12-18", "wash:case:2026-12-18", "booking:e-dad"]);
  });

  it("works the earlier summary and the filter counts out again for the person", () => {
    expect(at("s-mum").earlierBy.all).toEqual({ count: 4, points: 9, since: "2026-11-20" });
    expect(at("s-mum").counts).toEqual({ all: 6, care: 5, sleep: 0, shop: 1, visits: 0 });
  });
});

describe("a person with only an Mbolster", () => {
  const jamie = PEOPLE_FOUR[3]!;

  it("has nothing on the calendar, and says why", () => {
    expect(bolstersOnly(jamie)).toBe(true);
    expect(nothingOn(jamie)).toEqual({
      key: "s-jamie",
      name: "Jamie",
      title: "Nothing on Jamie's calendar",
      meta: "An Mbolster has no wash dates and is not re-adjusted. Its fillings warranty runs until 20 Nov 2036.",
    });
    expect(nothingOn(PEOPLE_FOUR[0]!).title).toBe("Nothing on your calendar");
  });

  it("has no wash due on the person card, while each pillow shows its own share", () => {
    const due = personWashes(peopleRead(), peopleData())!;
    expect(due["s-jamie"]).toBeUndefined();
    expect(due["s-mum"]).toEqual({ when: "today", on: "2026-12-18", what: "Sheets and case", points: 3 });
    expect(due.holder).toEqual({ when: "today", on: "2026-12-18", what: "Sheets and case", points: 3 });
  });
});

describe("the Showing row", () => {
  const person = (i: number): Pick<HomePerson, "key" | "name"> => ({ key: `p${i}`, name: i === 0 ? null : `Name ${i}` });

  it("is not there with one person on the account", () => {
    expect(showingChips([person(0)])).toBeNull();
    expect(showingChips([])).toBeNull();
  });

  it("shows every name for two to five people", () => {
    expect(showingChips([0, 1].map(person))?.chips.map((c) => c.label)).toEqual(["You", "Name 1"]);
    const five = showingChips([0, 1, 2, 3, 4].map(person))!;
    expect(five.chips).toHaveLength(5);
    expect(five.more).toEqual([]);
  });

  it("shows four names and puts the rest under more from six people", () => {
    const six = showingChips([0, 1, 2, 3, 4, 5].map(person))!;
    expect(six.chips.map((c) => c.label)).toEqual(["You", "Name 1", "Name 2", "Name 3"]);
    expect(six.more.map((c) => c.label)).toEqual(["Name 4", "Name 5"]);
  });

  it("renders a part once for every person it looks the same for", () => {
    const groups = byShowing(PEOPLE_FOUR, (s) => (s === "s-jamie" ? "none" : "wash"), (v) => v);
    expect(groups).toEqual([
      { value: "wash", showing: [null, "holder", "s-mum", "s-dad"] },
      { value: "none", showing: ["s-jamie"] },
    ]);
  });
});

describe("whose a visit, a complimentary visit and a review prompt are, from the order lines each person holds", () => {
  const built = ({ read, data }: ReturnType<typeof linkedMum>) => buildPillowYear(sampleInput(read, data));
  const row = (y: PillowYear, key: string) => rowsOf(y).find((r) => r.key === key);

  it("shows Mum her attended visit, her next visit and the Basic Mpillow review when her card is the re-adjusted link with no order line", () => {
    const sample = linkedMum();
    expect(sample.data.pillows!.people.find((p) => p.key === "s-mum")?.pillow).toMatchObject({ orderItemId: null, tier: null });
    const y = built(sample);
    expect(row(y, "visit:v-mum")).toMatchObject({ on: "2026-12-01", people: ["s-mum"] });
    expect(row(y, "booking:e-mum")).toMatchObject({ on: "2027-01-08", people: ["s-mum"] });
    expect(row(y, "write-review:p-basic")).toMatchObject({ title: "Review Mum's Basic Mpillow", people: ["s-mum"] });
    expect(keys(narrowYear(y, "s-mum"))).toEqual(expect.arrayContaining(["visit:v-mum", "booking:e-mum", "write-review:p-basic"]));
    const { people, units } = sample.data.pillows!;
    expect(readjustmentsBooked(people, units, sample.data.visits!.readjustments)["s-mum"]).toBe(MUM_VISIT.startsAt);
  });

  it("shows a person who holds two lines the visit booked on the line their card did not pick", () => {
    const sample = dadTwoLines();
    expect(sample.data.pillows!.people.find((p) => p.key === "s-dad")?.pillow?.orderItemId).toBe("i-dad");
    const y = built(sample);
    expect(row(y, "booking:e-dad-s")?.people).toEqual(["s-dad"]);
    expect(keys(narrowYear(y, "s-dad"))).toContain("booking:e-dad-s");
    const { people, units } = sample.data.pillows!;
    expect(readjustmentsBooked(people, units, sample.data.visits!.readjustments)["s-dad"]).toBe(DAD_OTHER_LINE.startsAt);
  });

  it("gives a booking and the complimentary visit on a line two people hold to the first holder in unit order", () => {
    const youFirst = built(sharedLine("holder"));
    expect(row(youFirst, "booking:e1")?.people).toEqual(["holder"]);
    expect(keys(narrowYear(youFirst, "s-dad"))).not.toContain("booking:e1");
    expect(row(youFirst, "complimentary")).toMatchObject({ title: "Book your complimentary re-adjustment", people: ["holder"] });

    const dadFirst = built(sharedLine("s-dad"));
    expect(row(dadFirst, "booking:e1")?.people).toEqual(["s-dad"]);
    expect(keys(narrowYear(dadFirst, "holder"))).not.toContain("booking:e1");
    expect(row(dadFirst, "complimentary")).toMatchObject({ title: "Book Dad's complimentary re-adjustment", people: ["s-dad"] });

    const { people, units } = sharedLine("holder").data.pillows!;
    expect(readjustmentsBooked(people, units, [{ on: NEXT_VISIT.startsAt, detail: null, orderItemId: "i-premium" }])).toMatchObject({
      holder: NEXT_VISIT.startsAt,
      "s-dad": null,
    });
  });

  it.each([
    ["before", false],
    ["after", true],
  ])("gives a pillow bought for someone else, with Who is this for? unanswered, to nobody, %s it arrives", (_when, delivered) => {
    const sample = giftPillow(delivered);
    const { units } = sample.data.pillows!;
    expect(units.find((u) => u.orderItemId === "i-gift")?.person).toBeNull();
    expect(units.find((u) => u.orderItemId === "i-dad")?.person).toBe("s-dad");
    expect(lineHolder(units, "i-gift")).toBeNull();
    const y = built(sample);
    expect(row(y, "complimentary")).toMatchObject({ title: "Book your complimentary re-adjustment", people: [] });
    expect(keys(narrowYear(y, "holder"))).not.toContain("complimentary");
  });

  it("reads who holds each pillow by the care read's rule, and each bolster from its answer", () => {
    const owners = pillowOwners({
      sleepers: [
        { id: "s-mum", name: "Mum" },
        { id: "s-dad", name: "Dad" },
      ],
      bought: [
        { orderItemId: "i-own", unit: 1, resultId: "res-own" },
        { orderItemId: "i-gift", unit: 1, resultId: "res-gift" },
        { orderItemId: "i-gift", unit: 2, resultId: "res-gift" },
        { orderItemId: "i-basic", unit: 1, resultId: null },
        { orderItemId: "i-taken", unit: 1, resultId: "res-taken" },
        { orderItemId: "i-gone", unit: 1, resultId: null },
      ],
      answers: [
        { orderItemId: "i-gift", unit: 2, sleeperId: "s-dad", removedAt: null },
        { orderItemId: "i-basic", unit: 1, sleeperId: "s-mum", removedAt: null },
        { orderItemId: "i-taken", unit: 1, sleeperId: "s-mum", removedAt: "2026-12-01T00:00:00Z" },
        { orderItemId: "i-gone", unit: 1, sleeperId: "s-removed", removedAt: null },
      ],
      forOthers: new Set(["res-gift", "res-taken"]),
    });
    expect(Object.fromEntries(owners)).toEqual({ "i-own#1": null, "i-gift#2": "s-dad", "i-basic#1": "s-mum", "i-taken#1": null });

    const units = homeUnits(
      PEOPLE_FOUR,
      [
        { orderItemId: "i-own", unit: 1, productType: "pillow", heldBy: null },
        { orderItemId: "i-gift", unit: 1, productType: "pillow", heldBy: null },
        { orderItemId: "i-gift", unit: 2, productType: "pillow", heldBy: "s-dad" },
        { orderItemId: "i-basic", unit: 1, productType: "pillow", heldBy: "s-mum" },
        { orderItemId: "i-bolster", unit: 1, productType: "bolster", heldBy: "s-jamie" },
        { orderItemId: "i-bolster", unit: 2, productType: "bolster", heldBy: "s-removed" },
        { orderItemId: "i-case", unit: 1, productType: "accessory", heldBy: null },
      ],
      [
        { orderItemId: "i-own", tier: "premium" },
        { orderItemId: "i-basic", tier: "basic" },
      ],
      owners,
    );
    expect(units).toEqual([
      { orderItemId: "i-own", unit: 1, productType: "pillow", tier: "premium", person: "holder" },
      { orderItemId: "i-gift", unit: 1, productType: "pillow", tier: null, person: null },
      { orderItemId: "i-gift", unit: 2, productType: "pillow", tier: null, person: "s-dad" },
      { orderItemId: "i-basic", unit: 1, productType: "pillow", tier: "basic", person: "s-mum" },
      { orderItemId: "i-bolster", unit: 1, productType: "bolster", tier: null, person: "s-jamie" },
      { orderItemId: "i-bolster", unit: 2, productType: "bolster", tier: null, person: null },
    ]);
  });
});
