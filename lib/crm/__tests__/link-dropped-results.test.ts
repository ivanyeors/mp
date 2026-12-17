import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { linkDroppedResults } from "@/lib/crm/link-dropped-results";
import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const result = (id: string, over: Record<string, unknown>) => ({
  id,
  status: null,
  source: "manual",
  payment_intent_id: null,
  created_at: "2026-11-01T00:00:00Z",
  updated_at: "2026-11-02T00:00:00Z",
  order_id: null,
  topup_paid_at: null,
  authorized_amount: null,
  assigned_at: null,
  customer_id: null,
  customer_email: `${id}@x.test`,
  customer_phone: null,
  archived_at: null,
  data: { configurator: "full", name: `Name ${id}` },
  ...over,
});

function db(): FakeDb {
  return {
    mp_config_responses: [
      result("r1-draft", {}),
      result("r2-declined", { status: "declined", payment_intent_id: "pi_2", authorized_amount: 320, customer_email: "Known@X.test " }),
      result("r3-saved", { status: "held", customer_phone: "+6591234567", data: { name: "Walk In" } }),
      result("r4-linked", { customer_id: "c-other" }),
      result("r5-no-email", { customer_email: null }),
      result("r6-captured", { status: "captured", payment_intent_id: "pi_6" }),
      result("r7-held-card", { status: "held", payment_intent_id: "pi_7", source: "online_purchase" }),
      result("r8-ordered", { status: "awaiting_payment", order_id: "o-8" }),
      result("r9-archived", { archived_at: "2026-12-01T00:00:00Z" }),
    ],
    customers: [{ id: "c-known", email: "known@x.test", marketing_email: "not_subscribed", marketing_email_source: null }],
    marketing_consent_events: [],
  };
}

const findOrCreate = (store: FakeDb) => async (email: string, fields: { first_name?: string; phone?: string }) => {
  const found = store.customers!.find((c) => c.email === email);
  if (found) return found.id as string;
  const id = `c-${store.customers!.length + 1}`;
  store.customers!.push({ id, email, marketing_email: "not_subscribed", marketing_email_source: null, ...fields });
  return id;
};

describe("linking older Dropped Results to their Customer", () => {
  it("counts in a dry run and changes nothing", async () => {
    const store = db();
    const before = structuredClone(store);
    const report = await linkDroppedResults(fakeSupabaseAdmin(store) as unknown as SupabaseClient, {
      apply: false,
      findOrCreate: async () => {
        throw new Error("a dry run creates no Customer");
      },
    });
    expect(report).toEqual({ found: 3, byReason: { stopped: 1, declined: 1, saved_not_bought: 1 }, linked: 0, linkedSince: 0, failed: [] });
    expect(store).toEqual(before);
  });

  it("links only Dropped Results with an email and no Customer, and records no consent", async () => {
    const store = db();
    const report = await linkDroppedResults(fakeSupabaseAdmin(store) as unknown as SupabaseClient, {
      apply: true,
      findOrCreate: findOrCreate(store),
    });
    expect(report.linked).toBe(3);
    const linked = Object.fromEntries(store.mp_config_responses!.map((r) => [r.id, r.customer_id]));
    expect(linked).toEqual({
      "r1-draft": "c-2",
      "r2-declined": "c-known",
      "r3-saved": "c-3",
      "r4-linked": "c-other",
      "r5-no-email": null,
      "r6-captured": null,
      "r7-held-card": null,
      "r8-ordered": null,
      "r9-archived": null,
    });
    expect(store.customers!.find((c) => c.id === "c-3")).toMatchObject({ first_name: "Walk In", phone: "+6591234567" });
    expect(store.customers!.every((c) => c.marketing_email === "not_subscribed" && c.marketing_email_source === null)).toBe(true);
    expect(store.marketing_consent_events).toEqual([]);
  });

  it("leaves a Result someone linked since alone", async () => {
    const store = db();
    const admin = fakeSupabaseAdmin(store) as unknown as SupabaseClient;
    const report = await linkDroppedResults(admin, {
      apply: true,
      findOrCreate: async (email, fields) => {
        if (email === "r1-draft@x.test") store.mp_config_responses!.find((r) => r.id === "r1-draft")!.customer_id = "c-staff";
        return findOrCreate(store)(email, fields);
      },
    });
    expect(report).toMatchObject({ linked: 2, linkedSince: 1 });
    expect(store.mp_config_responses!.find((r) => r.id === "r1-draft")!.customer_id).toBe("c-staff");
  });
});
