import { describe, it, expect } from "vitest";
import { transitionResult, type ResultState } from "@/lib/result-lifecycle";

const heldWithHold: ResultState = {
  status: "held",
  filling_template_id: null,
  payment_intent_id: "pi_abc",
};

const heldReviewOnly: ResultState = {
  status: "held",
  filling_template_id: null,
  payment_intent_id: null,
};

describe("transitionResult", () => {
  it("rejects illegal transitions", () => {
    expect(transitionResult(heldWithHold, { action: "accept" }).ok).toBe(false);
    expect(transitionResult(heldWithHold, { action: "capture" }).ok).toBe(false);
    expect(
      transitionResult(
        { status: "captured", filling_template_id: 1, payment_intent_id: "pi_abc" },
        { action: "assign", filling_template_id: 1 },
      ).ok,
    ).toBe(false);
  });

  it("assign requires a Filling Template", () => {
    const missing = transitionResult(heldWithHold, {
      action: "assign",
      filling_template_id: 0,
    });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error).toMatch(/Filling Template/i);

    const ok = transitionResult(heldWithHold, {
      action: "assign",
      filling_template_id: 42,
    });
    expect(ok).toEqual({ ok: true, status: "assigned", releaseHold: false });
  });

  it("allows assignment on a Result with no payment intent (in-store review-only)", () => {
    const ok = transitionResult(heldReviewOnly, {
      action: "assign",
      filling_template_id: 7,
    });
    expect(ok).toEqual({ ok: true, status: "assigned", releaseHold: false });
  });

  it("request_payment moves only a held Result with no hold to assigned", () => {
    expect(transitionResult(heldReviewOnly, { action: "request_payment" })).toEqual({
      ok: true,
      status: "assigned",
      releaseHold: false,
    });
    expect(transitionResult(heldWithHold, { action: "request_payment" }).ok).toBe(false);
    for (const status of ["assigned", "accepted", "captured", "expired", "awaiting_payment"] as const) {
      expect(
        transitionResult({ status, filling_template_id: 1, payment_intent_id: null }, { action: "request_payment" }).ok,
      ).toBe(false);
    }
  });

  it("capture requires Accept and a payment intent", () => {
    const assigned = transitionResult(heldWithHold, {
      action: "assign",
      filling_template_id: 1,
    });
    expect(assigned.ok).toBe(true);

    const beforeAccept = transitionResult(
      { status: "assigned", filling_template_id: 1, payment_intent_id: "pi_abc" },
      { action: "capture" },
    );
    expect(beforeAccept.ok).toBe(false);

    const acceptNoPi = transitionResult(
      { status: "assigned", filling_template_id: 1, payment_intent_id: null },
      { action: "accept" },
    );
    expect(acceptNoPi).toEqual({ ok: true, status: "accepted", releaseHold: false });

    const accepted = transitionResult(
      { status: "assigned", filling_template_id: 1, payment_intent_id: "pi_abc" },
      { action: "accept" },
    );
    expect(accepted).toEqual({ ok: true, status: "accepted", releaseHold: false });

    const noMoney = transitionResult(
      { status: "accepted", filling_template_id: 1, payment_intent_id: null },
      { action: "capture" },
    );
    expect(noMoney.ok).toBe(false);
    if (!noMoney.ok) expect(noMoney.error).toMatch(/balance payment/i);

    const captured = transitionResult(
      { status: "accepted", filling_template_id: 1, payment_intent_id: "pi_abc" },
      { action: "capture" },
    );
    expect(captured).toEqual({ ok: true, status: "captured", releaseHold: false });
  });

  it("captures a Result with no hold once its Balance payment is paid", () => {
    expect(
      transitionResult(
        {
          status: "accepted",
          filling_template_id: 1,
          payment_intent_id: null,
          balance_paid: true,
        },
        { action: "capture" },
      ),
    ).toEqual({ ok: true, status: "captured", releaseHold: false });
  });

  it("decline and expire release hold when present", () => {
    const declined = transitionResult(
      { status: "assigned", filling_template_id: 1, payment_intent_id: "pi_abc" },
      { action: "decline" },
    );
    expect(declined).toEqual({ ok: true, status: "declined", releaseHold: true });

    const declinedNoHold = transitionResult(
      { status: "assigned", filling_template_id: 1, payment_intent_id: null },
      { action: "decline" },
    );
    expect(declinedNoHold).toEqual({
      ok: true,
      status: "declined",
      releaseHold: false,
    });

    const expired = transitionResult(heldWithHold, { action: "expire" });
    expect(expired).toEqual({ ok: true, status: "expired", releaseHold: true });

    const expiredNoHold = transitionResult(heldReviewOnly, { action: "expire" });
    expect(expiredNoHold).toEqual({
      ok: true,
      status: "expired",
      releaseHold: false,
    });
  });

  describe("cancel", () => {
    it("voids a held Result and releases its hold", () => {
      expect(transitionResult(heldWithHold, { action: "cancel" })).toEqual({
        ok: true,
        status: "cancelled",
        releaseHold: true,
      });
    });

    it("voids an assigned Result — the state the SLA cron never watches", () => {
      expect(
        transitionResult(
          { status: "assigned", filling_template_id: 1, payment_intent_id: "pi_abc" },
          { action: "cancel" },
        ),
      ).toEqual({ ok: true, status: "cancelled", releaseHold: true });
    });

    it("releases nothing on a review-only Result", () => {
      expect(transitionResult(heldReviewOnly, { action: "cancel" })).toEqual({
        ok: true,
        status: "cancelled",
        releaseHold: false,
      });
    });

    it("expires an assigned Result whose hold has died", () => {
      expect(
        transitionResult(
          { status: "assigned", filling_template_id: 1, payment_intent_id: "pi_abc" },
          { action: "expire" },
        ),
      ).toEqual({ ok: true, status: "expired", releaseHold: true });
    });

    it("refuses to expire from anywhere money has moved", () => {
      for (const status of ["accepted", "captured", "declined", "expired"] as const) {
        const res = transitionResult(
          { status, filling_template_id: 1, payment_intent_id: "pi_abc" },
          { action: "expire" },
        );
        expect(res.ok, `expire should be refused from ${status}`).toBe(false);
      }
    });

    it("leaves terminal states terminal", () => {
      for (const status of ["captured", "declined", "expired", "cancelled"] as const) {
        const res = transitionResult(
          { status, filling_template_id: 1, payment_intent_id: "pi_abc" },
          { action: "cancel" },
        );
        expect(res.ok).toBe(false);
      }
    });
  });
});

describe("an in-person customisation's Order (ADR 0066)", () => {
  const awaiting: ResultState = { status: "awaiting_payment", filling_template_id: null, payment_intent_id: null };

  it("only a held or ended (Hold expired, Cancelled, Declined) Result with no card hold gets an unpaid Order", () => {
    expect(transitionResult(heldReviewOnly, { action: "order" })).toEqual({ ok: true, status: "awaiting_payment", releaseHold: false });
    expect(transitionResult({ ...heldReviewOnly, status: "expired" }, { action: "order" })).toEqual({ ok: true, status: "awaiting_payment", releaseHold: false });
    expect(transitionResult({ ...heldWithHold, status: "expired" }, { action: "order" }).ok).toBe(false);
    expect(transitionResult({ ...heldReviewOnly, status: "declined" }, { action: "order" })).toEqual({ ok: true, status: "awaiting_payment", releaseHold: false });
    expect(transitionResult({ ...heldReviewOnly, status: "cancelled" }, { action: "order" })).toEqual({ ok: true, status: "awaiting_payment", releaseHold: false });
    expect(transitionResult({ ...heldWithHold, status: "cancelled" }, { action: "order" }).ok).toBe(false);
    expect(transitionResult({ ...heldWithHold, status: "declined" }, { action: "order" }).ok).toBe(false);
    expect(transitionResult({ ...heldReviewOnly, status: "captured" }, { action: "order" }).ok).toBe(false);
    expect(transitionResult(heldWithHold, { action: "order" }).ok).toBe(false);
    expect(transitionResult({ ...heldReviewOnly, status: "assigned" }, { action: "order" }).ok).toBe(false);
    expect(transitionResult(awaiting, { action: "order" }).ok).toBe(false);
  });

  it("is captured only once its Order is paid", () => {
    expect(transitionResult(awaiting, { action: "capture" }).ok).toBe(false);
    expect(transitionResult({ ...awaiting, order_paid: true }, { action: "capture" })).toEqual({
      ok: true,
      status: "captured",
      releaseHold: false,
    });
  });

  it("is payable again when its Order closes unpaid, and can't be accepted, declined or cancelled meanwhile", () => {
    expect(transitionResult(awaiting, { action: "reopen" })).toEqual({ ok: true, status: "held", releaseHold: false });
    expect(transitionResult(heldReviewOnly, { action: "reopen" }).ok).toBe(false);
    for (const action of ["accept", "decline", "cancel", "expire"] as const) {
      expect(transitionResult(awaiting, { action }).ok).toBe(false);
    }
  });
});
