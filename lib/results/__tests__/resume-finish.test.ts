import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AftercareFakeDb } from "@/lib/aftercare/__tests__/fake-db";

const h = vi.hoisted(() => ({ db: {} as AftercareFakeDb, staff: false }));

vi.mock("@/lib/supabase/server", async () => {
  const { fakeAftercareDb: fake } = await import("@/lib/aftercare/__tests__/fake-db");
  return { supabaseAdmin: () => fake(h.db) };
});
vi.mock("@/lib/auth/admin", async () => {
  const { NextResponse: R } = await import("next/server");
  return { requireAnyAdmin: async () => (h.staff ? null : R.json({ error: "Unauthorized" }, { status: 401 })) };
});
vi.mock("@/lib/auth/user", () => ({ getAuthUser: async () => null }));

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
  customer_phone: null,
  addon_lines: [],
  data: { name: "Mum", shoulderLength: "40" },
  ...over,
});

beforeEach(() => {
  h.staff = false;
  h.db = { mp_config_responses: [assigned()], result_filling_placements: [], items: [] };
});

describe("loadResumeFinish: the finish link of a Result a Staff link gave the account's email (owner, 2026-12-18)", () => {
  it("fills in the Result's own email", async () => {
    expect(await loadResumeFinish(ID, TOKEN)).toMatchObject({ email: "grace@x.test", measurements: { name: "Mum" } });
  });

  it("leaves the account's email and its mark out for whoever holds the link", async () => {
    h.db.mp_config_responses = [assigned({ data: { name: "Mum", shoulderLength: "40", linkedEmail: "grace@x.test" } })];
    const finish = await loadResumeFinish(ID, TOKEN);
    expect(finish).toMatchObject({ email: "" });
    expect(finish!.measurements).toEqual({ name: "Mum", shoulderLength: "40" });
  });

  it("still fills it in for Staff", async () => {
    h.db.mp_config_responses = [assigned({ data: { name: "Mum", linkedEmail: "grace@x.test" } })];
    h.staff = true;
    expect(await loadResumeFinish(ID, TOKEN)).toMatchObject({ email: "grace@x.test" });
  });
});
