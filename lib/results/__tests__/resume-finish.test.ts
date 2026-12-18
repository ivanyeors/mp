import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AftercareFakeDb } from "@/lib/aftercare/__tests__/fake-db";

const h = vi.hoisted(() => ({ db: {} as AftercareFakeDb, staff: false, user: null as { id: string } | null }));

vi.mock("@/lib/supabase/server", async () => {
  const { fakeAftercareDb: fake } = await import("@/lib/aftercare/__tests__/fake-db");
  return { supabaseAdmin: () => fake(h.db) };
});
vi.mock("@/lib/auth/admin", async () => {
  const { NextResponse: R } = await import("next/server");
  return { requireAnyAdmin: async () => (h.staff ? null : R.json({ error: "Unauthorized" }, { status: 401 })) };
});
vi.mock("@/lib/auth/user", () => ({ getAuthUser: async () => h.user }));

const { loadResumeFinish } = await import("@/lib/results/resume-finish");

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TOKEN = "7d7d7d7d-0000-4000-8000-000000000050";
const GRACE = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

const assigned = (over: Record<string, unknown> = {}) => ({
  id: ID,
  status: "assigned",
  source: "staff_assisted",
  product_type: "pillow",
  shipping_address: null,
  assigned_size: "M",
  assigned_tier: "premium",
  access_token: TOKEN,
  customer_id: GRACE,
  customer_email: "grace@x.test",
  customer_phone: "+6580000001",
  addon_lines: [],
  data: { name: "Mum", shoulderLength: "40" },
  ...over,
});

const linked = { data: { name: "Mum", shoulderLength: "40", linkedEmail: "grace@x.test", linkedPhone: "+6580000001" } };

beforeEach(() => {
  h.staff = false;
  h.user = null;
  h.db = {
    mp_config_responses: [assigned()],
    result_filling_placements: [],
    items: [],
    customers: [{ id: GRACE, email: "grace@x.test", auth_user_id: "u-grace" }],
  };
});

describe("loadResumeFinish: the finish link of a Result a Staff link gave the account's email (owner, 2026-12-18)", () => {
  it("fills in the Result's own email and phone", async () => {
    expect(await loadResumeFinish(ID, TOKEN)).toMatchObject({
      email: "grace@x.test",
      phone: "+6580000001",
      measurements: { name: "Mum" },
    });
  });

  it("leaves the account's email, the phone and the mark out for whoever holds the link", async () => {
    h.db.mp_config_responses = [assigned(linked)];
    const finish = await loadResumeFinish(ID, TOKEN);
    expect(finish).toMatchObject({ email: "", phone: "" });
    expect(finish!.measurements).toEqual({ name: "Mum", shoulderLength: "40" });
    expect(JSON.stringify(finish)).not.toContain("grace@x.test");
    expect(JSON.stringify(finish)).not.toContain("+6580000001");
  });

  it("leaves the phone out even when it was the person's own before the link", async () => {
    h.db.mp_config_responses = [assigned({ ...linked, customer_phone: "+6591234567" })];
    expect(await loadResumeFinish(ID, TOKEN)).toMatchObject({ email: "", phone: "" });
  });

  it("still fills both in for the account holder signed in, and for Staff", async () => {
    h.db.mp_config_responses = [assigned(linked)];
    h.user = { id: "u-grace" };
    expect(await loadResumeFinish(ID, TOKEN)).toMatchObject({ email: "grace@x.test", phone: "+6580000001" });

    h.user = null;
    h.staff = true;
    expect(await loadResumeFinish(ID, TOKEN)).toMatchObject({ email: "grace@x.test", phone: "+6580000001" });
  });
});
