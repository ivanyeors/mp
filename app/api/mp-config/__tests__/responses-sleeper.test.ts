import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  existing: null as Row | null,
  sleepers: [] as Row[],
  caller: null as { id: string } | null,
  upsert: vi.fn(),
}));

vi.mock("@/lib/auth/admin", () => ({
  requireAnyAdmin: vi.fn().mockResolvedValue(null),
  requireAdmin: vi.fn().mockResolvedValue(null),
  getAdminContext: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/auth/user", () => ({ getAuthUser: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/customer-pillow/own", () => ({ loadSignedInCustomer: async () => h.caller }));
vi.mock("@/lib/assist-link", () => ({ getStaffByAssistCode: async () => ({ staffId: "staff-1", code: "ASSIST1" }) }));
vi.mock("@/lib/rate-limit", () => ({
  clientIp: () => "127.0.0.1",
  rateLimitExceeded: vi.fn().mockResolvedValue(false),
}));
vi.mock("@/lib/results/access", async (orig) => ({
  ...(await orig<typeof import("@/lib/results/access")>()),
  requireResultAccess: vi.fn().mockResolvedValue({ ok: true }),
}));
vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from: (table: string) => {
      const filters: [string, unknown][] = [];
      const b = {
        select: () => b,
        eq: (c: string, v: unknown) => (filters.push([c, v]), b),
        maybeSingle: async () => {
          if (table === "mp_config_responses") return { data: h.existing, error: null };
          const hit = h.sleepers.find((r) => filters.every(([c, v]) => r[c] === v)) ?? null;
          return { data: hit, error: null };
        },
        upsert: h.upsert,
      };
      return b;
    },
  }),
}));

const { POST } = await import("@/app/api/mp-config/responses/route");

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MUM = "11111111-1111-4111-8111-111111111111";
const THEIR_MUM = "22222222-2222-4222-8222-222222222222";

const post = (data: Row, extra: Row = {}) =>
  POST(
    new Request("https://x.test/api/mp-config/responses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: ID, data, ...extra }),
    }),
  );

const writtenData = () => (h.upsert.mock.calls[0]![0] as { data: Row }).data;

beforeEach(() => {
  vi.clearAllMocks();
  h.upsert.mockResolvedValue({ error: null });
  h.existing = null;
  h.caller = { id: "cust-1" };
  h.sleepers = [
    { id: MUM, customer_id: "cust-1", name: "Mum" },
    { id: THEIR_MUM, customer_id: "cust-2", name: "Mum" },
  ];
});

describe("POST /api/mp-config/responses: a picked person must be the caller's", () => {
  it("refuses another Customer's person and saves nothing", async () => {
    const res = await post({ name: "Mum", pillowFor: "other", sleeperId: THEIR_MUM });
    expect(res.status).toBe(403);
    expect(h.upsert).not.toHaveBeenCalled();
  });

  it("never stores a picked person when nobody is signed in, and saves the rest", async () => {
    h.caller = null;
    expect((await post({ name: "Mum", shoulderLength: "41", pillowFor: "other", sleeperId: MUM })).status).toBe(200);
    expect(writtenData()).toMatchObject({ name: "Mum", shoulderLength: "41" });
    expect(writtenData()).not.toHaveProperty("sleeperId");
    expect(writtenData()).not.toHaveProperty("pillowFor");
  });

  it("never stores a picked person on an Assist link, even for a signed-in Customer", async () => {
    expect((await post({ name: "Mum", pillowFor: "other", sleeperId: MUM }, { assistCode: "ASSIST1" })).status).toBe(200);
    expect(writtenData()).toMatchObject({ name: "Mum" });
    expect(writtenData()).not.toHaveProperty("sleeperId");
    expect(writtenData()).not.toHaveProperty("pillowFor");
  });

  it("keeps the caller's own person on the Result", async () => {
    expect((await post({ name: "Mum", pillowFor: "other", sleeperId: MUM })).status).toBe(200);
    expect(writtenData()).toMatchObject({ name: "Mum", pillowFor: "other", sleeperId: MUM });
  });

  it("refuses an id that is not a uuid", async () => {
    expect((await post({ name: "Mum", pillowFor: "other", sleeperId: "mum" })).status).toBe(400);
  });

  it("clears the pick when the configurator sends none", async () => {
    h.existing = { status: null, data: { name: "Mum", pillowFor: "other", sleeperId: MUM } };
    expect((await post({ name: "Robin", pillowFor: "other", sleeperId: null })).status).toBe(200);
    expect(writtenData()).toMatchObject({ name: "Robin", pillowFor: "other" });
    expect(writtenData()).not.toHaveProperty("sleeperId");
  });

  it("drops a pick on a pillow for me", async () => {
    expect((await post({ name: "Ada", pillowFor: "self", sleeperId: MUM })).status).toBe(200);
    expect(writtenData()).not.toHaveProperty("sleeperId");
  });

  it("keeps a stored pick through a save that does not send it", async () => {
    h.existing = { status: "held", data: { name: "Mum", pillowFor: "other", sleeperId: MUM } };
    h.caller = null;
    expect((await post({ shoulderLength: "41" })).status).toBe(200);
    expect(writtenData()).toMatchObject({ sleeperId: MUM, pillowFor: "other" });
  });
});

describe("POST /api/mp-config/responses: an old pick sent back after Staff relinked the Draft", () => {
  const STAFF_ANSWER = { pillowFor: "other", sleeperId: THEIR_MUM, pillowForBy: "staff" };
  const relinked = () => ({ status: null, data: { name: "Mum", shoulderLength: "40", ...STAFF_ANSWER } });

  it("keeps the stored answer and saves the rest when nobody is signed in", async () => {
    h.existing = relinked();
    h.caller = null;
    const res = await post({ name: "Mum", shoulderLength: "41", pillowFor: "other", sleeperId: MUM });
    expect(res.status).toBe(200);
    expect(writtenData()).toEqual({ name: "Mum", shoulderLength: "41", ...STAFF_ANSWER });
  });

  it("still refuses a signed-in Customer a person who isn't theirs", async () => {
    h.existing = relinked();
    h.caller = { id: "cust-3" };
    const res = await post({ name: "Mum", shoulderLength: "41", pillowFor: "other", sleeperId: MUM });
    expect(res.status).toBe(403);
    expect(h.upsert).not.toHaveBeenCalled();
  });
});
