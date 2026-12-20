import { describe, expect, it } from "vitest";
import type { OwnPillowView } from "@/lib/customer-pillow/view";
import type { ReadjustablePurchaseView, ReadjustmentContext } from "@/lib/readjustment/purchases";
import type { ProfilePersonCard } from "@/lib/sleepers/profile";
import {
  complimentaryWindow,
  fillingsWarranties,
  homePeople,
  homeResults,
  latestOrder,
  lineHolder,
  readjustmentsBooked,
  type HomePerson,
  type HomeUnit,
} from "../tiles";
import { DEFAULT_VISIT_POINTS, visitPointsFrom } from "../visit-points";

const view = (over: Partial<OwnPillowView> = {}): OwnPillowView => ({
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
  ...over,
});

const facts = {
  lines: [
    { orderId: "o-new", orderItemId: "i-pillow-s", productType: "pillow", tier: "basic", size: "S" },
    { orderId: "o-new", orderItemId: "i-pillow-m", productType: "pillow", tier: "premium", size: "M" },
    { orderId: "o-new", orderItemId: "i-bolster", productType: "bolster", tier: null, size: null },
    { orderId: "o-old", orderItemId: "i-old", productType: "pillow", tier: "basic", size: "S" },
  ],
  orders: [
    { id: "o-new", orderNumber: "MP-10482", deliveredAt: "2026-11-20T03:00:00Z" },
    { id: "o-old", orderNumber: "MP-10217", deliveredAt: null },
  ],
};

describe("visitPointsFrom", () => {
  it("reads the setting, and falls back to 50 when it is missing or not a number", () => {
    expect(visitPointsFrom("75")).toBe(75);
    expect(visitPointsFrom("0")).toBe(0);
    expect(visitPointsFrom(null)).toBe(DEFAULT_VISIT_POINTS);
    expect(visitPointsFrom(undefined)).toBe(50);
    expect(visitPointsFrom("fifty")).toBe(50);
    expect(visitPointsFrom("-5")).toBe(50);
  });
});

describe("homePeople", () => {
  const cards: ProfilePersonCard[] = [
    { key: "holder", name: null, pillow: view(), bolsters: [] },
    { key: "s-dad", name: "Dad", pillow: null, bolsters: [{ key: "i-bolster#1", title: "Mbolster", orderNumber: "MP-10482" }] },
    { key: "s-mum", name: "Mum", pillow: view({ source: "fitting", orderNumber: null, size: "S" }), bolsters: [] },
  ];
  const people = homePeople(cards, facts);

  it("takes the tier from the order line of the same size, and the arrival date from delivery in Singapore time", () => {
    expect(people[0]?.pillow).toMatchObject({
      product: "Premium Mpillow",
      tier: "premium",
      arrivedOn: "2026-11-20",
      orderNumber: "MP-10482",
      orderItemId: "i-pillow-m",
    });
  });

  it("takes the order line the person holds when two people have pillows from one order", () => {
    const twoOnOneOrder: ProfilePersonCard[] = [
      { key: "holder", name: null, pillow: view(), bolsters: [] },
      { key: "s-dad", name: "Dad", pillow: view(), bolsters: [] },
    ];
    const sameSize = {
      ...facts,
      lines: [
        { orderId: "o-new", orderItemId: "i-you", productType: "pillow", tier: "premium", size: "M" },
        { orderId: "o-new", orderItemId: "i-dad", productType: "pillow", tier: "premium", size: "M" },
      ],
    };
    const held = [
      { orderItemId: "i-dad", unit: 1, productType: "pillow", heldBy: "s-dad" },
      { orderItemId: "i-you", unit: 1, productType: "pillow", heldBy: null },
    ];
    expect(homePeople(twoOnOneOrder, sameSize, held).map((p) => p.pillow?.orderItemId)).toEqual(["i-you", "i-dad"]);
  });

  it("keeps the line, tier and delivery of a pillow the person holds once Staff re-adjusted it and the card shows the link", () => {
    const linked: ProfilePersonCard[] = [
      { key: "holder", name: null, pillow: view(), bolsters: [] },
      { key: "s-mum", name: "Mum", pillow: view({ source: "linked", orderNumber: null, size: "S", readjusted: true }), bolsters: [] },
    ];
    const held = [
      { orderItemId: "i-pillow-m", unit: 1, productType: "pillow", heldBy: null },
      { orderItemId: "i-old", unit: 1, productType: "pillow", heldBy: "s-mum" },
    ];
    const withOld = { ...facts, orders: [facts.orders[0]!, { id: "o-old", orderNumber: "MP-10217", deliveredAt: "2026-08-20T03:00:00Z" }] };
    expect(homePeople(linked, withOld, held)[1]?.pillow).toMatchObject({
      product: "Basic Mpillow",
      tier: "basic",
      arrivedOn: "2026-08-20",
      orderNumber: "MP-10217",
      orderItemId: "i-old",
    });
    expect(homePeople(linked, withOld, [])[1]?.pillow).toMatchObject({ product: "Mpillow", tier: null, orderItemId: null });
  });

  it("matches a bolster by its order line, and leaves a pillow from a fitting without tier or arrival", () => {
    expect(people[1]?.bolsters).toEqual([{ key: "i-bolster#1", arrivedOn: "2026-11-20", orderNumber: "MP-10482" }]);
    expect(people[2]?.pillow).toMatchObject({ product: "Mpillow", tier: null, arrivedOn: null });
  });

  it("covers premium pillows and bolsters by the fillings warranty for ten years, but not Basic Mpillow", () => {
    const basic = homePeople([{ key: "holder", name: null, pillow: view({ orderNumber: "MP-10217", size: "S" }), bolsters: [] }], {
      ...facts,
      orders: [{ id: "o-old", orderNumber: "MP-10217", deliveredAt: "2026-08-20T03:00:00Z" }],
    });
    expect(fillingsWarranties(basic)).toEqual([]);
    expect(fillingsWarranties(people)).toEqual([
      { key: "holder", product: "Premium Mpillow", name: null, arrivedOn: "2026-11-20", until: "2036-11-20" },
      { key: "s-dad", product: "Mbolster", name: "Dad", arrivedOn: "2026-11-20", until: "2036-11-20" },
    ]);
  });
});

describe("complimentaryWindow", () => {
  const purchase = (quote: ReadjustablePurchaseView["quote"]): ReadjustablePurchaseView => ({
    source: "platform",
    orderItemId: "i-pillow-m",
    productType: "pillow",
    tier: "premium",
    paidAt: "2026-11-14T02:00:00Z",
    units: 1,
    orderNumber: "MP-10482",
    label: "Premium Mpillow · Size M",
    imageUrl: null,
    quote,
  });
  const context = (quote: ReadjustablePurchaseView["quote"]): ReadjustmentContext => ({
    purchases: [purchase(quote)],
    fee: 30,
    policy: { freeVisits: 1, freeWindowDays: 60 },
    today: "2026-12-18",
  });

  it("offers one complimentary visit until the window closes", () => {
    expect(complimentaryWindow(context({ complimentary: true, fee: 0, seq: 1, freeUntil: "2027-01-13" }), null)).toEqual({
      orderItemId: "i-pillow-m",
      product: "Premium Mpillow",
      freeUntil: "2027-01-13",
      daysLeft: 26,
      windowDays: 60,
      freeVisits: 1,
      bookedFor: null,
    });
  });

  it("shows the booked visit once the complimentary visit is taken by an upcoming booking", () => {
    const booked = complimentaryWindow(context({ complimentary: false, fee: 30, reason: "free_visit_used" }), "2027-01-05T06:30:00Z");
    expect(booked).toMatchObject({ freeUntil: "2027-01-13", daysLeft: 26, bookedFor: "2027-01-05T06:30:00Z" });
  });

  it("shows nothing when the window has ended or the visit was used with nothing booked", () => {
    expect(complimentaryWindow(context({ complimentary: false, fee: 30, reason: "window_ended" }), "2027-01-05T06:30:00Z")).toBeNull();
    expect(complimentaryWindow(context({ complimentary: false, fee: 30, reason: "free_visit_used" }), null)).toBeNull();
  });
});

describe("latestOrder", () => {
  const order = (over: Partial<Parameters<typeof latestOrder>[0][number]>) => ({
    customer_id: "c1",
    order_number: "MP-1",
    status: "delivered" as const,
    paid_at: "2026-11-14T02:00:00Z",
    shipped_at: null,
    delivered_at: null,
    created_at: "2026-11-14T01:00:00Z",
    items: [],
    ...over,
  });

  it("is the newest paid order of this customer, never someone else's or an unpaid one", () => {
    const found = latestOrder(
      [
        order({ order_number: "MP-10217", created_at: "2026-08-18T01:00:00Z" }),
        order({ order_number: "MP-10482", created_at: "2026-11-14T01:00:00Z", items: [{ id: "x", quantity: 1, product_title: "Mbolster" }] }),
        order({ order_number: "MP-99999", created_at: "2026-12-01T01:00:00Z", customer_id: "someone-else" }),
        order({ order_number: "MP-10500", created_at: "2026-12-10T01:00:00Z", status: "pending" }),
      ],
      "c1",
    );
    expect(found).toMatchObject({ number: "MP-10482", stage: "delivered", lines: ["Mbolster"] });
    expect(latestOrder([order({ customer_id: "someone-else" })], "c1")).toBeNull();
  });

  it("leaves out a cancelled, refunded or disputed order, and shows the one before it", () => {
    const kept = order({ order_number: "MP-10482", created_at: "2026-11-14T01:00:00Z", status: "shipped" });
    const gone = (["cancelled", "refunded", "disputed", "payment_failed", "pending"] as const).map((status, i) =>
      order({ order_number: `MP-2000${i}`, created_at: `2026-12-1${i}T01:00:00Z`, status }),
    );
    expect(latestOrder([kept, ...gone], "c1")).toMatchObject({ number: "MP-10482", stage: "shipped" });
    expect(latestOrder(gone, "c1")).toBeNull();
  });

  it("shows a partly refunded order at the step its dates reached", () => {
    const part = (over: Partial<Parameters<typeof latestOrder>[0][number]>) =>
      latestOrder([order({ status: "partially_refunded", ...over })], "c1")?.stage;
    expect(part({})).toBe("confirmed");
    expect(part({ shipped_at: "2026-11-18T02:00:00Z" })).toBe("shipped");
    expect(part({ shipped_at: "2026-11-18T02:00:00Z", delivered_at: "2026-11-20T03:00:00Z" })).toBe("delivered");
    expect(latestOrder([order({ status: "processing" })], "c1")?.stage).toBe("processing");
    expect(latestOrder([order({ status: "confirmed" })], "c1")?.stage).toBe("confirmed");
  });
});

describe("matching a booking to a person by the order lines they hold", () => {
  const person = (key: string, name: string | null, orderItemId: string | null): HomePerson => ({
    key,
    name,
    pillow: { view: view(), product: "Premium Mpillow", tier: "premium", arrivedOn: "2026-11-20", orderNumber: "MP-10482", orderItemId },
    bolsters: [],
  });
  const unit = (orderItemId: string, n: number, who: string | null, productType: HomeUnit["productType"] = "pillow"): HomeUnit => ({
    orderItemId,
    unit: n,
    productType,
    tier: productType === "pillow" ? "premium" : null,
    person: who,
  });
  const at = (on: string, orderItemId: string | null) => ({ on, detail: "Premium Mpillow · Size M", orderItemId });
  const you = person("holder", null, "i-you");
  const mum = person("s-mum", "Mum", "i-mum");
  const dad: HomePerson = { key: "s-dad", name: "Dad", pillow: null, bolsters: [{ key: "i-bolster#1", arrivedOn: null, orderNumber: "MP-1" }] };
  const units = [unit("i-you", 1, "holder"), unit("i-mum", 1, "s-mum"), unit("i-bolster", 1, "s-dad", "bolster")];

  it("gives each person their own earliest booking, matched by the line they hold", () => {
    expect(
      readjustmentsBooked([you, mum, dad], units, [
        at("2027-02-01T06:30:00Z", "i-you"),
        at("2027-01-08T02:00:00Z", "i-mum"),
        at("2027-01-05T06:30:00Z", "i-you"),
      ]),
    ).toEqual({ holder: "2027-01-05T06:30:00Z", "s-mum": "2027-01-08T02:00:00Z", "s-dad": null });
  });

  it("tells two pillows of the same product and size apart by their order line", () => {
    const ben = person("s-ben", "Ben", "i-ben");
    expect(readjustmentsBooked([you, ben], [unit("i-you", 1, "holder"), unit("i-ben", 1, "s-ben")], [at("2027-01-05T06:30:00Z", "i-ben")])).toEqual({
      holder: null,
      "s-ben": "2027-01-05T06:30:00Z",
    });
  });

  it("books nobody from a booking with no order line, or on a line nobody on the account holds", () => {
    expect(readjustmentsBooked([you, mum], units, [at("2027-01-05T06:30:00Z", null), at("2027-01-06T06:30:00Z", "i-unlisted")])).toEqual({
      holder: null,
      "s-mum": null,
    });
  });

  it("finds Mum by the line she holds when her card, re-adjusted by Staff, carries no order line", () => {
    const linkedMum = person("s-mum", "Mum", null);
    expect(readjustmentsBooked([you, linkedMum], units, [at("2027-01-08T02:00:00Z", "i-mum")])).toEqual({
      holder: null,
      "s-mum": "2027-01-08T02:00:00Z",
    });
  });

  it("finds a person who holds two lines by the line their card did not pick", () => {
    const both = [...units, unit("i-dad-2", 1, "s-mum")];
    expect(readjustmentsBooked([you, mum], both, [at("2027-01-12T02:00:00Z", "i-dad-2")])).toEqual({ holder: null, "s-mum": "2027-01-12T02:00:00Z" });
  });

  it("gives a booking on a line several people hold to the first holder in unit order, and only to them", () => {
    const twin = person("s-dad", "Dad", "i-you");
    const youFirst = [unit("i-you", 2, "s-dad"), unit("i-you", 1, "holder")];
    const dadFirst = [unit("i-you", 2, "holder"), unit("i-you", 1, "s-dad")];
    expect(readjustmentsBooked([you, twin], youFirst, [at("2027-01-05T06:30:00Z", "i-you")])).toEqual({ holder: "2027-01-05T06:30:00Z", "s-dad": null });
    expect(readjustmentsBooked([you, twin], dadFirst, [at("2027-01-05T06:30:00Z", "i-you")])).toEqual({ holder: null, "s-dad": "2027-01-05T06:30:00Z" });
    expect(lineHolder(youFirst, "i-you")).toBe("holder");
    expect(lineHolder(dadFirst, "i-you")).toBe("s-dad");
  });

  it("skips a unit nobody is named for, and names no one for no line", () => {
    expect(lineHolder([unit("i-you", 1, null), unit("i-you", 2, "s-dad")], "i-you")).toBe("s-dad");
    expect(lineHolder(units, "i-bolster")).toBe("s-dad");
    expect(lineHolder(units, null)).toBeNull();
    expect(lineHolder(units, "i-unlisted")).toBeNull();
  });
});

describe("homeResults", () => {
  it("names products the way the page does, newest first, three at most", () => {
    const result = (id: string, product: string, fit: string | null, createdAt: string, status = "In production") => ({
      id,
      product,
      fit,
      status,
      createdAt,
      hasStatusPage: status !== "Not finished",
      photos: [],
    });
    const home = homeResults({
      people: [
        {
          key: "holder",
          heading: "For you",
          results: [
            result("r1", "Mpillow Premium", "Size M", "2026-11-10T00:00:00Z"),
            result("r2", "Mbolster", "Length: long", "2026-12-02T00:00:00Z", "Not finished"),
            result("r3", "Mpillow Basic", "Size S", "2026-08-01T00:00:00Z", "Expired"),
          ],
        },
        { key: "name:mum", heading: "For Mum", results: [result("r4", "Mpillow Basic", "Size S", "2026-07-01T00:00:00Z")] },
      ],
      olderNotShown: false,
    });
    expect(home.results.map((r) => [r.title, r.state, r.forWhom])).toEqual([
      ["Mbolster · Long", "Draft", null],
      ["Premium Mpillow · Size M", "In production", null],
      ["Basic Mpillow · Size S", "Closed", null],
    ]);
    expect(home.more).toBe(true);
  });
});
