import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ row: null as Record<string, unknown> | null }));

vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => {
    const b = {
      from: () => b,
      select: () => b,
      eq: () => b,
      maybeSingle: async () => ({ data: h.row, error: null }),
    };
    return b;
  },
}));

const { loadResumeDraft } = await import("@/lib/results/resume-draft");

const ID = "3f2b8c1e-7d4a-4e9b-a1c2-5d6e7f8a9b0c";
const TOKEN = "7d7d7d7d-0000-4000-8000-000000000050";
const MUM = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  h.row = {
    id: ID,
    status: null,
    source: "online_customization",
    product_type: "pillow",
    data: { name: "Wei Ling", gender: "female", configurator: "basic", notes: "x" },
    customer_email: "wei@example.com",
    access_token: TOKEN,
  };
});

describe("loadResumeDraft", () => {
  it("reopens the Draft for its token, with its answers, email and configurator", async () => {
    await expect(loadResumeDraft(ID, TOKEN)).resolves.toEqual({
      id: ID,
      token: TOKEN,
      answers: { name: "Wei Ling", gender: "female" },
      email: "wei@example.com",
      configurator: "basic",
    });
  });

  it("leaves Staff's answer out, so the configurator never sends it back", async () => {
    h.row = { ...h.row!, data: { name: "Mum", pillowFor: "other", sleeperId: MUM, pillowForBy: "staff" } };
    expect((await loadResumeDraft(ID, TOKEN))?.answers).toEqual({ name: "Mum" });
  });

  it("still hands back the customer's own answer", async () => {
    h.row = { ...h.row!, data: { name: "Mum", pillowFor: "other", sleeperId: MUM } };
    expect((await loadResumeDraft(ID, TOKEN))?.answers).toEqual({ name: "Mum", pillowFor: "other", sleeperId: MUM });
  });

  it("refuses a wrong or missing token", async () => {
    await expect(loadResumeDraft(ID, "9b8a7f6e-0000-4b3a-8f2e-1d0c9b8a7f6e")).resolves.toBeNull();
    await expect(loadResumeDraft(ID, undefined)).resolves.toBeNull();
  });

  it("refuses an id that is not one", async () => {
    await expect(loadResumeDraft("not-a-uuid", TOKEN)).resolves.toBeNull();
    await expect(loadResumeDraft(undefined, TOKEN)).resolves.toBeNull();
  });

  it("refuses a Draft that no longer is one, an Mbolster and an Assisted customisation", async () => {
    for (const over of [{ status: "held" }, { status: "assigned" }, { product_type: "bolster" }, { source: "staff_assisted" }]) {
      h.row = { ...h.row!, ...over };
      await expect(loadResumeDraft(ID, TOKEN)).resolves.toBeNull();
    }
  });

  it("refuses a Draft that does not exist", async () => {
    h.row = null;
    await expect(loadResumeDraft(ID, TOKEN)).resolves.toBeNull();
  });
});
