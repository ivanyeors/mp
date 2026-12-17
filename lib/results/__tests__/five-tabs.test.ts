import { describe, expect, it } from "vitest";
import { dropReason, type DropReasonKind } from "../drop-reason";
import { countBuckets, entryBuckets, groupPairs, type QueueMember, type QueueRow } from "../queue-pairs";
import {
  bucketFor,
  resultStage,
  STAGE_BUCKETS,
  type BucketOrder,
  type ResultStage,
  type StageBucket,
  type StageInput,
  type StuckReason,
} from "../result-stage";

const NOW = new Date("2026-12-17T08:00:00Z");
const TODAY = "2026-12-17T06:00:00Z";
const LAST_WEEK = "2026-12-09T06:00:00Z";

type Order = NonNullable<StageInput["order"]> & BucketOrder;
type Case = Omit<StageInput, "order"> & { order: Order | null; data?: unknown };

const base: Case = {
  status: "held",
  source: "online_purchase",
  payment_intent_id: "pi_1",
  created_at: TODAY,
  order_id: null,
  topup_paid_at: null,
  authorized_amount: 320,
  order: null,
};

const order = (over: Partial<Order> = {}): Order => ({
  status: "confirmed",
  delivered_at: null,
  needs_attention: false,
  paid_at: TODAY,
  payment_link_sent_at: null,
  ...over,
});

const unpaidOrder = (over: Partial<Order> = {}) => order({ status: "pending", paid_at: null, ...over });

const online = (over: Partial<Case>): Case => ({ ...base, ...over });
const assistLink = (over: Partial<Case>): Case => ({
  ...base,
  source: "staff_assisted",
  payment_intent_id: null,
  authorized_amount: null,
  ...over,
});
const staffDevice = (over: Partial<Case>): Case => ({
  ...base,
  source: "manual",
  payment_intent_id: null,
  authorized_amount: null,
  ...over,
});
const captured = (o: Order) => ({ status: "captured", order_id: "o1", order: o });
const inPerson = (o: Order) => ({ status: "awaiting_payment", order_id: "o1", order: o });

function staged(c: Case) {
  return resultStage(c, NOW);
}

function tabOf(c: Case): StageBucket {
  return bucketFor({ ...staged(c), status: c.status, order: c.order });
}

type Row = [channel: string, label: string, tab: StageBucket, c: Case];

const ROWS: Row[] = [
  ["online", "a Draft that stopped part-way", "dropped", online({ status: null, payment_intent_id: null, authorized_amount: null, data: { configurator: "full" } })],
  ["online", "left at the card step", "dropped", online({ payment_intent_id: null })],
  ["online", "card held, build not assigned", "to_do", online({})],
  ["online", "assigned, waiting on Accept", "waiting", online({ status: "assigned" })],
  ["online", "assigned, hold about to end", "waiting", online({ status: "assigned", created_at: LAST_WEEK })],
  ["online", "top-up paid, not settled", "to_do", online({ status: "assigned", topup_paid_at: TODAY })],
  ["online", "linked to an Order without capture", "to_do", online({ status: "accepted", order_id: "o1", order: order() })],
  ["online", "Accept interrupted", "to_do", online({ status: "accepted" })],
  ["online", "declined", "dropped", online({ status: "declined" })],
  ["online", "hold expired", "dropped", online({ status: "expired" })],
  ["online", "cancelled by Staff", "dropped", online({ status: "cancelled" })],
  ["online", "paid, to build", "done", online(captured(order()))],
  ["online", "paid, building", "done", online(captured(order({ status: "processing" })))],
  ["online", "paid, shipped", "done", online(captured(order({ status: "shipped" })))],
  ["online", "paid, delivered", "done", online(captured(order({ status: "delivered", delivered_at: TODAY })))],
  ["online", "paid, Order refunded", "done", online(captured(order({ status: "refunded" })))],
  ["online", "paid, Order needs attention", "done", online(captured(order({ needs_attention: true })))],
  ["Assist link", "waiting to be assigned", "to_do", assistLink({})],
  ["Assist link", "assigned, waiting on a Balance payment", "waiting", assistLink({ status: "assigned", created_at: LAST_WEEK })],
  ["Assist link", "paid, confirmed", "done", assistLink(captured(order()))],
  ["Assist link", "paid, Order cancelled", "done", assistLink(captured(order({ status: "cancelled" })))],
  ["Assist link", "cancelled before paying", "dropped", assistLink({ status: "cancelled" })],
  ["Staff device", "measured and left", "dropped", staffDevice({ status: null })],
  ["Staff device", "Save without purchasing", "dropped", staffDevice({})],
  ["Staff device", "Pay: link sent, not paid", "waiting", staffDevice(inPerson(unpaidOrder({ payment_link_sent_at: TODAY })))],
  ["Staff device", "Pay in-store: waiting for Mark as paid", "to_do", staffDevice(inPerson(unpaidOrder()))],
  ["Staff device", "Pay in-store, its Order flagged before payment", "to_do", staffDevice(inPerson(unpaidOrder({ needs_attention: true })))],
  ["Staff device", "Pay: link payment failed, retrying", "waiting", staffDevice(inPerson(unpaidOrder({ status: "payment_failed", payment_link_sent_at: TODAY })))],
  ["Staff device", "paid, before the Result settles", "done", staffDevice(inPerson(order()))],
  ["Staff device", "Order cancelled unpaid", "dropped", staffDevice(inPerson(unpaidOrder({ status: "cancelled", payment_link_sent_at: TODAY })))],
  ["Staff device", "Pay in-store Order cancelled unpaid", "dropped", staffDevice(inPerson(unpaidOrder({ status: "cancelled" })))],
  ["Staff device", "paid Self-collect, handed over at payment", "done", staffDevice(captured(order({ status: "delivered", delivered_at: TODAY })))],
  ["Staff device", "paid, shipped to an address", "done", staffDevice(captured(order({ status: "shipped" })))],
];

describe("five tabs: each Result lands in exactly one tab", () => {
  it.each(ROWS)("%s: %s lands in %s", (_channel, _label, tab, c) => {
    expect(tabOf(c)).toBe(tab);
    const entry = groupPairs([{ row: { id: "r", ...c }, ...staged(c) } as QueueMember<QueueRow>])[0]!;
    expect(STAGE_BUCKETS.filter((b) => entryBuckets(entry).has(b))).toEqual([tab]);
  });

  it("covers every stage and every stuck reason", () => {
    const stages = new Set<ResultStage>(ROWS.map(([, , , c]) => staged(c).stage));
    const reasons = new Set<StuckReason>(ROWS.map(([, , , c]) => staged(c).stuckReason).filter((r): r is StuckReason => r !== null));
    const allStages: ResultStage[] = [
      "measurement_only", "needs_assign", "awaiting_customer", "awaiting_payment", "to_build",
      "building", "shipped", "handed_over", "closed", "stuck",
    ];
    const allReasons: StuckReason[] = [
      "abandoned_checkout", "measurement_residue", "hold_rotting", "topup_unsettled",
      "order_mismatch", "needs_attention", "accept_interrupted",
    ];
    expect([...stages].sort()).toEqual([...allStages].sort());
    expect([...reasons].sort()).toEqual([...allReasons].sort());
  });

  it("covers each channel in every tab it can reach", () => {
    const reach = (channel: string) => new Set(ROWS.filter((r) => r[0] === channel).map((r) => r[2]));
    expect([...reach("online")].sort()).toEqual(["done", "dropped", "to_do", "waiting"]);
    expect([...reach("Assist link")].sort()).toEqual(["done", "dropped", "to_do", "waiting"]);
    expect([...reach("Staff device")].sort()).toEqual(["done", "dropped", "to_do", "waiting"]);
  });
});

describe("the money problems", () => {
  it.each<[string, Case, StuckReason]>([
    ["top-up paid, not settled", online({ status: "assigned", topup_paid_at: TODAY }), "topup_unsettled"],
    ["linked to an Order without capture", online({ status: "accepted", order_id: "o1", order: order() }), "order_mismatch"],
    ["Accept interrupted", online({ status: "accepted" }), "accept_interrupted"],
  ])("%s is To do, red", (_label, c, reason) => {
    expect(staged(c).stuckReason).toBe(reason);
    expect(tabOf(c)).toBe("to_do");
  });

  it("a paid Result is Done even when its Order needs attention", () => {
    const c = online(captured(order({ status: "delivered", delivered_at: TODAY, needs_attention: true })));
    expect(staged(c)).toEqual({ stage: "stuck", stuckReason: "needs_attention" });
    expect(tabOf(c)).toBe("done");
  });

  it("an unpaid Result whose Order needs attention stays To do", () => {
    const c = staffDevice(inPerson(unpaidOrder({ needs_attention: true, payment_link_sent_at: TODAY })));
    expect(staged(c).stuckReason).toBe("needs_attention");
    expect(tabOf(c)).toBe("to_do");
  });
});

describe("Pay is told from Pay in-store", () => {
  it("an Order whose Payment link was sent waits on the customer", () => {
    expect(tabOf(staffDevice(inPerson(unpaidOrder({ payment_link_sent_at: TODAY }))))).toBe("waiting");
  });

  it("an Order whose link was never sent waits on Staff to Mark as paid", () => {
    expect(tabOf(staffDevice(inPerson(unpaidOrder())))).toBe("to_do");
  });
});

describe("dropReason", () => {
  const draft = { status: null, source: "manual", data: { configurator: "full", name: "A" } };
  const cases: Array<[DropReasonKind, string | RegExp, Case]> = [
    ["stopped", /^Stopped at /, online({ ...draft, payment_intent_id: null, authorized_amount: null })],
    ["stopped", /^Stopped at /, staffDevice({ status: null, data: { name: "B" } })],
    ["card_step", "Left at the card step", online({ payment_intent_id: null })],
    ["saved_not_bought", "Saved, not bought", staffDevice({})],
    ["declined", "Declined", online({ status: "declined" })],
    ["hold_expired", "Hold expired", online({ status: "expired" })],
    ["cancelled", "Cancelled", online({ status: "cancelled" })],
    ["did_not_pay", "Did not pay", staffDevice(inPerson(unpaidOrder({ status: "cancelled", payment_link_sent_at: TODAY })))],
    ["did_not_pay", "Did not pay", staffDevice(inPerson(unpaidOrder({ status: "cancelled" })))],
  ];

  it.each(cases)("names %s (%s)", (kind, label, c) => {
    const reason = dropReason({ ...staged(c), status: c.status, order: c.order, data: c.data });
    expect(reason?.kind).toBe(kind);
    expect(reason?.label).toMatch(label);
  });

  it("gives every Dropped row in the tab table a reason, and nothing else one", () => {
    for (const [, label, tab, c] of ROWS) {
      const reason = dropReason({ ...staged(c), status: c.status, order: c.order, data: c.data });
      expect(reason === null, label).toBe(tab !== "dropped");
    }
  });

  it("covers every reason", () => {
    const kinds = new Set(cases.map(([k]) => k));
    expect([...kinds].sort()).toEqual(
      ["cancelled", "card_step", "declined", "did_not_pay", "hold_expired", "saved_not_bought", "stopped"],
    );
  });
});

describe("a Paired build counts once per tab", () => {
  const pair = (anchor: Case, companion: Case) =>
    groupPairs([
      { row: { id: "a", paired_build_id: "a", product_type: "pillow", ...anchor }, ...staged(anchor) },
      { row: { id: "b", paired_build_id: "a", product_type: "bolster", ...companion }, ...staged(companion) },
    ] as QueueMember<QueueRow>[]);

  it("both paid: one Done row, counted once", () => {
    const entries = pair(online(captured(order())), online(captured(order({ needs_attention: true }))));
    expect(entries).toHaveLength(1);
    expect(countBuckets(entries)).toEqual({ to_do: 0, waiting: 0, done: 1, dropped: 0 });
  });

  it("anchor assigned, companion waiting to be assigned: once in To do and once in Waiting", () => {
    const entries = pair(online({ status: "assigned" }), online({}));
    expect(entries).toHaveLength(1);
    expect(countBuckets(entries)).toEqual({ to_do: 1, waiting: 1, done: 0, dropped: 0 });
  });

  it("both left at the card step: one Dropped row", () => {
    const entries = pair(online({ payment_intent_id: null }), online({ payment_intent_id: null }));
    expect(countBuckets(entries)).toEqual({ to_do: 0, waiting: 0, done: 0, dropped: 1 });
  });
});
