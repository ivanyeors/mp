import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";
import { createFakeSupabase, type Row } from "@/lib/reviews/__tests__/fake-supabase";

const BEN = "00000000-0000-4000-8000-0000000be001";
const SIEW_LAN = "00000000-0000-4000-8000-0000000be002";
const LINKED = "00000000-0000-4000-b500-000000000002";
const LINKED_KEPT = "00000000-0000-4000-b500-000000000004";
const UNLINKED = "00000000-0000-4000-b500-000000000005";
const GUEST = "00000000-0000-4000-b500-000000000006";
const STAFF_CUSTOMER = "00000000-0000-4000-8000-0000000be003";
const WEBP = Buffer.from("RIFF\0\0\0\0WEBPVP8 fake");
const DATA_URL = `data:image/webp;base64,${WEBP.toString("base64")}`;

const h = vi.hoisted(() => ({
  user: null as { id: string } | null,
  tables: {} as Record<string, Row[]>,
  read: [] as string[],
}));

vi.mock("@/lib/auth/user", () => ({ getAuthUser: async () => h.user }));
vi.mock("@/lib/auth/admin", () => {
  const staffOnly = async () =>
    h.user?.id === "auth-staff" ? null : NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return { requireAdmin: staffOnly, requireAnyAdmin: staffOnly };
});
vi.mock("@/lib/results/sizing-photo-drive", async (orig) => ({
  ...(await orig<typeof import("@/lib/results/sizing-photo-drive")>()),
  photoDriveFromEnv: () => null,
}));
vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => {
    const db = createFakeSupabase(h.tables);
    return { from: (table: string) => (h.read.push(table), db.from(table)) };
  },
}));

const { GET } = await import("../route");

const get = (id: string, view = "front", query = "") =>
  GET(new Request(`https://x.test/api/account/results/${id}/sizing-photos/${view}${query}`), {
    params: Promise.resolve({ id, view }),
  });

const signIn = (authUserId: string) => {
  h.user = { id: authUserId };
};

beforeEach(() => {
  h.user = null;
  h.read = [];
  h.tables = {
    customers: [
      { id: BEN, email: "ben@example.test", auth_user_id: "auth-ben" },
      { id: SIEW_LAN, email: "siewlan@example.test", auth_user_id: "auth-siewlan" },
      { id: STAFF_CUSTOMER, email: "staff@example.test", auth_user_id: "auth-staff" },
    ],
    mp_config_responses: [
      { id: LINKED, customer_id: BEN, customer_email: "ben@example.test", access_token: "tok-linked" },
      { id: LINKED_KEPT, customer_id: BEN, customer_email: "siewlan@example.test", access_token: "tok-kept" },
      { id: UNLINKED, customer_id: SIEW_LAN, customer_email: "siewlan@example.test", access_token: "tok-unlinked" },
      { id: GUEST, customer_id: null, customer_email: "  BEN@Example.TEST ", access_token: "tok-guest" },
    ],
    mp_config_response_photos: [LINKED, LINKED_KEPT, UNLINKED, GUEST].flatMap((id) => [
      { response_id: id, view: "front", data_url: DATA_URL, drive_file_id: null, screening_status: "passed" },
      { response_id: id, view: "side", data_url: DATA_URL, drive_file_id: null, screening_status: "unchecked" },
    ]),
  };
});

describe("GET /api/account/results/[id]/sizing-photos/[view]", () => {
  it("serves the holder a photo of a Sleeper's Result linked to their account, never to be cached", async () => {
    signIn("auth-ben");
    const res = await get(LINKED);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(Buffer.from(await res.arrayBuffer()).equals(WEBP)).toBe(true);
  });

  it("goes by the account the Result is linked to, not only the email on it", async () => {
    signIn("auth-ben");
    expect((await get(LINKED_KEPT)).status).toBe(200);
  });

  it("serves nothing of a Result once it is unlinked, not even with its token, and reads no photo", async () => {
    signIn("auth-ben");
    expect((await get(UNLINKED)).status).toBe(404);
    expect((await get(UNLINKED, "front", "?token=tok-unlinked")).status).toBe(404);
    expect(h.read).not.toContain("mp_config_response_photos");

    signIn("auth-siewlan");
    expect((await get(UNLINKED)).status).toBe(200);
  });

  it("serves a Result with no account to the holder whose email it carries, in any case or padding", async () => {
    signIn("auth-ben");
    expect((await get(GUEST)).status).toBe(200);
  });

  it("serves nothing of a Result on another account that still carries the holder's email", async () => {
    h.tables.mp_config_responses!.find((r) => r.id === UNLINKED)!.customer_email = "Ben@example.test";
    signIn("auth-ben");
    expect((await get(UNLINKED)).status).toBe(404);
    expect(h.read).not.toContain("mp_config_response_photos");
  });

  it("serves a signed-in Staff member only what their own Customer account owns", async () => {
    signIn("auth-staff");
    expect((await get(LINKED)).status).toBe(404);
    expect(h.read).not.toContain("mp_config_response_photos");
  });

  it("asks a visitor to sign in and reads nothing, whatever token they hold", async () => {
    const res = await get(LINKED, "front", "?token=tok-linked");
    expect(res.status).toBe(401);
    expect(h.read).toEqual([]);
  });

  it("serves a customer only photos the check passed", async () => {
    signIn("auth-ben");
    expect((await get(LINKED, "side")).status).toBe(404);
  });

  it("400s an unknown view or id before reading", async () => {
    signIn("auth-ben");
    expect((await get(LINKED, "back")).status).toBe(400);
    expect((await get("not-a-uuid")).status).toBe(400);
    expect(h.read).toEqual([]);
  });
});
