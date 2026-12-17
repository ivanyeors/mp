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
  UNPAID_ORDER_NOTE,
  unpaidOrderWait,
} from "../result-stage";

const NOW = new Date("2026-12-17T08:00:00Z");
const TODAY = "2026-12-17T06:00:00Z";
const LAST_WEEK = "2026-12-09T06:00:00Z";
const LIVE_UNTIL = "2099-01-01T00:00:00Z";
const EXPIRED_AT = "2026-12-10T06:00:00Z";

type Order = NonNullable<StageInput["order"]> & BucketOrder;
type Case = Omit<StageInput, "order"> & { order: Order | null; assigned_at?: string | null; data?: unknown };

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
const counter = (over: Partial<Case>): Case => ({
  ...base,
  payment_intent_id: null,
  authorized_amount: null,
  ...over,
});
const captured = (o: Order) => ({ status: "captured", order_id: "o1", order: o });
const inPerson = (o: Order) => ({ status: "awaiting_payment", order_id: "o1", assigned_at: TODAY, order: o });
const reopened = { status: "held", order_id: null, order: null, assigned_at: TODAY };

function staged(c: Case) {
  return resultStage(c, NOW);
}

function tabOf(c: Case): StageBucket {
  return bucketFor({ ...c, ...staged(c) }, NOW);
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
  ["Staff device", "submitted at the counter, its Order not made yet", "to_do", counter({})],
  ["Staff device", "Pay: link emailed and live, not paid", "waiting", counter(inPerson(unpaidOrder({ payment_link_sent_at: TODAY, payment_link_expires_at: LIVE_UNTIL })))],
  ["Staff device", "Pay: link emailed, payment failed, link still live", "waiting", counter(inPerson(unpaidOrder({ status: "payment_failed", payment_link_sent_at: TODAY, payment_link_expires_at: LIVE_UNTIL })))],
  ["Staff device", "Pay: link emailed, expired, Order not yet cancelled", "to_do", counter(inPerson(unpaidOrder({ payment_link_sent_at: LAST_WEEK, payment_link_expires_at: EXPIRED_AT })))],
  ["Staff device", "Pay: the email failed, link never sent", "to_do", counter(inPerson(unpaidOrder({ payment_link_expires_at: LIVE_UNTIL })))],
  ["Staff device", "Pay in-store: waiting for Mark as paid", "to_do", counter(inPerson(unpaidOrder({ payment_link_expires_at: LIVE_UNTIL })))],
  ["Staff device", "Pay in-store, its Order flagged before payment", "to_do", counter(inPerson(unpaidOrder({ needs_attention: true })))],
  ["Staff device", "paid, before the Result settles", "done", counter(inPerson(order()))],
  ["Staff device", "its unpaid Order cancelled or its link expired (reopened as held)", "dropped", counter(reopened)],
  ["Staff device", "paid Self-collect, handed over at payment", "done", counter(captured(order({ status: "delivered", delivered_at: TODAY })))],
  ["Staff device", "paid, shipped to an address", "done", counter(captured(order({ status: "shipped" })))],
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
    const c = counter(inPerson(unpaidOrder({ needs_attention: true, payment_link_sent_at: TODAY, payment_link_expires_at: LIVE_UNTIL })));
    expect(staged(c).stuckReason).toBe("needs_attention");
    expect(tabOf(c)).toBe("to_do");
  });
});

describe("Pay is told from Pay in-store by the Payment link", () => {
  const sent = { payment_link_sent_at: TODAY, payment_link_expires_at: LIVE_UNTIL };

  it("a link emailed and still live waits on the customer", () => {
    const o = unpaidOrder(sent);
    expect(unpaidOrderWait(o, NOW)).toBe("link_live");
    expect(tabOf(counter(inPerson(o)))).toBe("waiting");
  });

  it("a link emailed but past its expiry, its Order still pending, is To do and says the link expired", () => {
    const o = unpaidOrder({ payment_link_sent_at: LAST_WEEK, payment_link_expires_at: EXPIRED_AT });
    expect(unpaidOrderWait(o, NOW)).toBe("link_expired");
    expect(tabOf(counter(inPerson(o)))).toBe("to_do");
    expect(UNPAID_ORDER_NOTE.link_expired).toMatch(/Payment link expired/);
  });

  it("a link never emailed (Pay in-store, or Pay whose email failed) is To do, with a note true for both", () => {
    const o = unpaidOrder({ payment_link_expires_at: LIVE_UNTIL });
    expect(unpaidOrderWait(o, NOW)).toBe("link_not_sent");
    expect(tabOf(counter(inPerson(o)))).toBe("to_do");
    expect(UNPAID_ORDER_NOTE.link_not_sent).toMatch(/Mark as paid/);
    expect(UNPAID_ORDER_NOTE.link_not_sent).toMatch(/send the Payment link/);
    expect(UNPAID_ORDER_NOTE.link_not_sent).not.toMatch(/in-store/i);
  });
});

describe("Did not pay: the Result an unpaid Order's cancel reopened", () => {
  it("is Dropped, not To do, once the trigger set it back to held with no Order", () => {
    const c = counter(reopened);
    expect(staged(c).stage).toBe("needs_assign");
    expect(tabOf(c)).toBe("dropped");
  });

  it("a counter Result submitted but never made into an Order stays To do", () => {
    expect(tabOf(counter({}))).toBe("to_do");
  });

  it("an online build with a card hold is never read as reopened", () => {
    expect(tabOf(online({ assigned_at: TODAY }))).toBe("to_do");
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
    ["did_not_pay", "Did not pay", counter(reopened)],
    ["did_not_pay", "Did not pay", staffDevice(reopened)],
  ];

  it.each(cases)("names %s (%s)", (kind, label, c) => {
    const reason = dropReason({ ...c, ...staged(c) });
    expect(reason?.kind).toBe(kind);
    expect(reason?.label).toMatch(label);
  });

  it("gives every Dropped row in the tab table a reason, and nothing else one", () => {
    for (const [, label, tab, c] of ROWS) {
      const reason = dropReason({ ...c, ...staged(c) });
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
