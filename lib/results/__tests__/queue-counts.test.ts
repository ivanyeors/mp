import { describe, expect, it } from "vitest";
import { countQueue, openingTab, type StageableRow } from "../queue-counts";

const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const ahead = (days: number) => new Date(Date.now() + days * DAY).toISOString();

const row = (id: string, extra: Partial<StageableRow>): StageableRow => ({
  id,
  status: "held",
  source: "online_purchase",
  payment_intent_id: null,
  created_at: ago(1),
  order_id: null,
  paired_build_id: null,
  ...extra,
});

const QUEUE_FIXTURE: StageableRow[] = [
  row("needs-assign", { payment_intent_id: "pi_1" }),
  row("pair-anchor", { payment_intent_id: "pi_2", paired_build_id: "pair-anchor" }),
  row("pair-companion", { payment_intent_id: "pi_2", paired_build_id: "pair-anchor" }),
  row("unpaid-order-no-link", {
    status: "awaiting_payment",
    order_id: "o1",
    order: { status: "pending", paid_at: null, payment_link_sent_at: null },
  }),
  row("unpaid-order-link-live", {
    status: "awaiting_payment",
    order_id: "o2",
    order: { status: "pending", paid_at: null, payment_link_sent_at: ago(1), payment_link_expires_at: ahead(5) },
  }),
  row("did-not-pay-reopened", { assigned_at: ago(2) }),
  row("hold-rotting", { status: "assigned", payment_intent_id: "pi_3", created_at: ago(7), assigned_at: ago(6.5) }),
  row("assigned", { status: "assigned", payment_intent_id: "pi_4", assigned_at: ago(0.5) }),
  row("paid", { status: "captured" }),
  row("archived-measurement", { source: "manual", archived_at: ago(1) }),
];

describe("one count for the Results tabs and the sidebar badge", () => {
  it("counts a Paired build once, Orders awaiting payment in To do, and reopened or rotting holds where their tab is", () => {
    expect(countQueue(QUEUE_FIXTURE)).toEqual({
      to_do: 3,
      waiting: 3,
      done: 1,
      dropped: 1,
      archived: 1,
    });
  });

  it("opens on To do, or on Waiting on customer when To do is empty", () => {
    expect(openingTab(countQueue(QUEUE_FIXTURE))).toBe("to_do");
    const noToDo = QUEUE_FIXTURE.filter((r) => ["unpaid-order-link-live", "assigned", "paid"].includes(r.id));
    expect(countQueue(noToDo).to_do).toBe(0);
    expect(openingTab(countQueue(noToDo))).toBe("waiting");
  });
});
