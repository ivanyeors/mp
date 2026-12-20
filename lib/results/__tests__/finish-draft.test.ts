import { describe, expect, it } from "vitest";
import { isGuestDraft } from "@/lib/draft-reminders";
import { rowDropReason } from "../drop-reason";
import { draftToFinish, finishesDraft } from "../dropped-assignment";
import { notPaidInStoreReason, offersPaidInStore, paidInStoreReason } from "../paid-in-store-rules";
import { rowAmount, rowBucket, type QueueRowInput } from "../queue-row";
import { resultStage } from "../result-stage";
import { dropRuleMatrix } from "./drop-rule-matrix";

const NOW = new Date("2026-12-20T08:00:00Z");
const MADE = "2026-12-19T06:00:00.000Z";

const draft = (extra: Record<string, unknown> = {}) => ({
  id: "draft-1",
  status: null as string | null,
  source: "manual",
  payment_intent_id: null as string | null,
  created_at: MADE,
  order_id: null as string | null,
  topup_paid_at: null,
  authorized_amount: null as number | null,
  assigned_at: null as string | null,
  attribution_source: null as string | null,
  data: { name: "Ada", step: "fillings" },
  ...extra,
});

const finished = (row: ReturnType<typeof draft>) => ({
  ...row,
  status: "held",
  product_type: "pillow",
  assigned_size: "M",
  assigned_tier: "premium",
  final_amount: 436,
});

const queueRow = (row: Record<string, unknown>): QueueRowInput => {
  const facts = row as unknown as QueueRowInput;
  return { ...facts, ...resultStage(facts as never, NOW), currency: "SGD", order: null };
};

describe("which Draft Staff may finish by hand", () => {
  const rows = dropRuleMatrix(NOW);

  it("only a Draft on Dropped with no card hold and no Order, and finishing keeps it on Dropped", () => {
    const offered = rows.filter((r) => finishesDraft(r, NOW));
    expect(offered.length).toBeGreaterThan(20);
    for (const row of offered) {
      expect(row.status).toBeNull();
      expect(row.payment_intent_id).toBeNull();
      expect(row.order_id).toBeNull();
      expect(rowDropReason({ ...row, order: null }, NOW)?.kind).toBe("stopped");
      const after = { ...row, status: "held" };
      expect(rowDropReason({ ...after, order: null }, NOW), JSON.stringify(row)).not.toBeNull();
    }
  });

  it("is never a Result already in the money path", () => {
    for (const row of rows.filter((r) => r.status != null)) expect(finishesDraft(row, NOW)).toBe(false);
  });

  it("is never an Assist link or Partner-assisted Draft, nor one with a card hold or an Order", () => {
    expect(finishesDraft(draft(), NOW)).toBe(true);
    expect(finishesDraft(draft({ source: "staff_assisted" }), NOW)).toBe(false);
    expect(finishesDraft(draft({ attribution_source: "assist" }), NOW)).toBe(false);
    expect(finishesDraft(draft({ payment_intent_id: "pi_x" }), NOW)).toBe(false);
    expect(finishesDraft(draft({ order_id: "order-1" }), NOW)).toBe(false);
  });

  it("is not offered for a Draft whose finished state would leave Dropped (an online purchase is To do once held)", () => {
    expect(finishesDraft(draft({ source: "online_purchase" }), NOW)).toBe(false);
  });

  it("picks the Draft build of a Paired build, and nothing once both are finished", () => {
    const pillow = finished(draft({ id: "p" }));
    const bolster = draft({ id: "b" });
    expect(draftToFinish([pillow, bolster], NOW)).toBe("b");
    expect(draftToFinish([pillow, finished(bolster)], NOW)).toBeNull();
  });
});

describe("a finished Draft", () => {
  it("reads Saved, not bought and stays on Dropped", () => {
    const after = finished(draft());
    expect(rowDropReason({ ...after, order: null }, NOW)?.label).toBe("Saved, not bought");
    expect(rowBucket(queueRow(after), NOW)).toBe("dropped");
  });

  it("is offered record-as-paid; the unfinished Draft is not, and is told to finish it first", () => {
    const before = draft();
    expect(paidInStoreReason(before, NOW)).toBeNull();
    expect(offersPaidInStore([before], NOW)).toBe(false);
    expect(notPaidInStoreReason(before, NOW)).toMatch(/Finish customisation… on Results and save its build first/);

    const after = finished(before);
    expect(paidInStoreReason(after, NOW)).toBe("saved_not_bought");
    expect(offersPaidInStore([after], NOW)).toBe(true);
  });

  it("a Paired build is offered record-as-paid only once both builds are finished", () => {
    const pillow = finished(draft({ id: "p" }));
    const bolster = draft({ id: "b" });
    expect(offersPaidInStore([pillow, bolster], NOW)).toBe(false);
    expect(offersPaidInStore([pillow, finished(bolster)], NOW)).toBe(true);
  });

  it("shows its amount on Results instead of —", () => {
    expect(rowAmount([queueRow({ ...draft(), final_amount: null })], NOW)).toBeNull();
    expect(rowAmount([queueRow(finished(draft()))], NOW)).toEqual({ amount: 436, currency: "SGD", kind: "quoted" });
  });

  it("gets no Draft reminder", () => {
    const guest = {
      ...draft({ source: "manual", data: { configurator: "full" } }),
      product_type: "pillow",
      measured_by_type: "by_user",
      customer_email: "ada@example.com",
      access_token: "t",
      updated_at: MADE,
    };
    expect(isGuestDraft(guest)).toBe(true);
    expect(isGuestDraft({ ...guest, status: "held" })).toBe(false);
  });
});
