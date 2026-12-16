import { describe, expect, it } from "vitest";
import { qrMatrix } from "@/lib/qr/qr-matrix";
import {
  cardRequestLapsed,
  cardRequestPath,
  cardRequestTarget,
  configuratorKeepsResult,
  isAwaitingCard,
} from "@/lib/results/awaiting-card";

describe("isAwaitingCard", () => {
  it("is a held Result quoted for a card hold that no card has authorised", () => {
    expect(isAwaitingCard({ status: "held", payment_intent_id: null, authorized_amount: 580 })).toBe(true);
  });
  it("is not one once the card is authorised", () => {
    expect(isAwaitingCard({ status: "held", payment_intent_id: "pi_1", authorized_amount: 580 })).toBe(false);
  });
  it("is not a submission sent with no card asked for", () => {
    expect(isAwaitingCard({ status: "held", payment_intent_id: null, authorized_amount: null })).toBe(false);
  });
  it("is not a draft or an ended Result", () => {
    expect(isAwaitingCard({ status: null, payment_intent_id: null, authorized_amount: 580 })).toBe(false);
    expect(isAwaitingCard({ status: "expired", payment_intent_id: null, authorized_amount: 580 })).toBe(false);
  });
});

describe("configuratorKeepsResult", () => {
  it("keeps a draft", () => {
    expect(configuratorKeepsResult({ is_final: false })).toBe(true);
  });
  it("keeps a Result the shopper backed out of paying, so Proceed reuses it", () => {
    expect(configuratorKeepsResult({ is_final: true, awaiting_card: true })).toBe(true);
  });
  it("keeps a Result paid at the counter whose Order waits for payment, so Pay again opens that Order", () => {
    expect(configuratorKeepsResult({ is_final: true, awaiting_card: false, awaiting_payment: true })).toBe(true);
  });
  it("starts fresh after a submitted Result", () => {
    expect(configuratorKeepsResult({ is_final: true, awaiting_card: false })).toBe(false);
    expect(configuratorKeepsResult({ is_final: true })).toBe(false);
    expect(configuratorKeepsResult({ is_final: true, awaiting_payment: false })).toBe(false);
  });
});

describe("cardRequestLapsed", () => {
  const touched = "2026-12-01T00:00:00.000Z";
  it("holds for seven days", () => {
    expect(cardRequestLapsed(touched, new Date("2026-12-07T23:59:00.000Z"))).toBe(false);
  });
  it("lapses after seven days", () => {
    expect(cardRequestLapsed(touched, new Date("2026-12-08T00:00:00.000Z"))).toBe(true);
  });
});

describe("the card request link", () => {
  const id = "00000000-0000-4000-a000-000000000001";
  const token = "00000000-0000-4000-a000-000000000002";
  const path = cardRequestPath(id, token);

  it("fits the QR code on the production address", () => {
    expect(() => qrMatrix(`https://www.mpillow.com${path}`)).not.toThrow();
  });
  it("leads back to the customer's Result page with its token", () => {
    const search = new URL(`https://www.mpillow.com${path}`).searchParams;
    expect(cardRequestTarget(search)).toBe(`/results/${id}?token=${token}`);
  });
  it("leads nowhere when either part is malformed", () => {
    expect(cardRequestTarget(new URLSearchParams("i=abc&t=def"))).toBeNull();
    expect(cardRequestTarget(new URLSearchParams(`i=${id}`))).toBeNull();
  });
});
