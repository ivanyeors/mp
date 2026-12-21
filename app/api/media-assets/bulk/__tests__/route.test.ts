import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const h = vi.hoisted(() => ({
  grants: null as Set<string> | null,
  supabaseAdmin: vi.fn(() => {
    throw new Error("this test reaches no database");
  }),
}));

vi.mock("@/lib/auth/admin", () => ({
  requireAdmin: vi.fn(async (permission: string) => {
    if (!h.grants) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    return h.grants.has(permission) ? null : NextResponse.json({ error: "You don't have permission to change this" }, { status: 403 });
  }),
}));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: h.supabaseAdmin }));

const { POST } = await import("@/app/api/media-assets/bulk/route");

const ID = "6f1c2b9e-3d4a-4e8b-9c1d-2a3b4c5d6e7f";

function post(body: string) {
  return POST(new Request("http://x/api/media-assets/bulk", { method: "POST", body }));
}

beforeEach(() => {
  h.grants = null;
  h.supabaseAdmin.mockClear();
});

describe("POST /api/media-assets/bulk", () => {
  it("refuses a signed-in admin without the media permission, before any read", async () => {
    h.grants = new Set(["page-builder", "inventory"]);
    const res = await post(JSON.stringify({ action: "delete", ids: [ID] }));
    expect(res.status).toBe(403);
    expect(h.supabaseAdmin).not.toHaveBeenCalled();
  });

  it("refuses a role that can only view Media, before any read", async () => {
    h.grants = new Set(["media"]);
    const res = await post(JSON.stringify({ action: "delete", ids: [ID] }));
    expect(res.status).toBe(403);
    expect(h.supabaseAdmin).not.toHaveBeenCalled();
  });

  it("refuses an anonymous caller", async () => {
    const res = await post(JSON.stringify({ action: "delete", ids: [ID] }));
    expect(res.status).toBe(401);
    expect(h.supabaseAdmin).not.toHaveBeenCalled();
  });

  it("answers 400 with the reason for a bad request", async () => {
    h.grants = new Set(["media", "media-edit"]);
    const ids = Array.from({ length: 501 }, (_, i) => `${i.toString(16).padStart(8, "0")}-0000-4000-8000-000000000000`);
    const res = await post(JSON.stringify({ action: "delete", ids }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "ids must list 1 to 500 assets" });
    expect(h.supabaseAdmin).not.toHaveBeenCalled();
  });

  it("answers 400 for a body that is not JSON", async () => {
    h.grants = new Set(["media", "media-edit"]);
    const res = await post("{action:");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Send a JSON body" });
  });

  it("answers 500 when the database fails", async () => {
    h.grants = new Set(["media", "media-edit"]);
    const res = await post(JSON.stringify({ action: "delete", ids: [ID] }));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "this test reaches no database" });
  });
});
