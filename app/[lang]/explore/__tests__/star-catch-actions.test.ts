import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import fc from "fast-check";
import ts from "typescript";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createStarCatchDb } from "@/.claude/skills/preview/fixtures/star-catch.mjs";
import { FIELDS, type FieldId } from "@/lib/star-catch/field";
import { starX, starY } from "@/lib/star-catch/path";
import { createRound, replay, tap } from "@/lib/star-catch/round";
import { RULES } from "@/lib/star-catch/rules";
import { FALLBACK_NAME, publicName } from "@/lib/star-catch/server";
import { SIM_VERSION } from "@/lib/star-catch/version";

type Customer = { id: string; email: string; first_name: string | null; last_name: string | null; auth_user_id?: string | null };
type PartnerRow = {
  id: string;
  auth_user_id: string | null;
  email: string;
  application_status: string;
  partner_id: string | null;
  backup_email?: string | null;
  backup_email_verified?: boolean;
};
type PartnerStatus = "approved" | "pending" | "rejected";
type Call = { name: string; args: Record<string, unknown> };

const h = vi.hoisted(() => ({
  db: null as unknown as ReturnType<typeof createStarCatchDb>,
  now: 0,
  seed: 0,
  enabled: true,
  customers: [] as Customer[],
  jar: new Map<string, string>(),
  cookieSets: [] as { name: string; value: string; options: Record<string, unknown> }[],
  user: null as { id: string; email: string; email_confirmed_at: string; last_sign_in_at: string } | null,
  staff: false,
  adminUsers: [] as { auth_user_id: string; is_active: boolean }[],
  partnerUsers: [] as PartnerRow[],
  lookups: 0,
  customerId: null as string | null,
  linked: "cccccccc-0000-4000-8000-000000000001",
  ip: "203.0.113.9",
  hits: new Map<string, number>(),
  rateCalls: [] as { bucket: string; key: string }[],
  broken: new Set<string>(),
  failOnce: new Set<string>(),
  onRpc: null as null | ((fn: string) => Promise<void> | void),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (h.jar.has(name) ? { name, value: h.jar.get(name) } : undefined),
    set: (name: string, value: string, options: Record<string, unknown>) => {
      h.jar.set(name, value);
      h.cookieSets.push({ name, value, options });
    },
    delete: (name: string) => {
      h.jar.delete(name);
    },
  }),
  headers: async () => new Headers({ "x-forwarded-for": `${h.ip}, 10.0.0.1` }),
}));
vi.mock("@/lib/auth/user", () => ({
  getAuthUser: async () => {
    h.lookups += 1;
    return h.user;
  },
  getAuthIdentity: async () => h.user,
}));
vi.mock("@/lib/auth/admin", () => ({
  getAdminContext: async () => {
    h.lookups += 1;
    const user = h.user;
    const staff = h.staff || (user !== null && h.adminUsers.some((a) => a.auth_user_id === user.id && a.is_active));
    return staff ? { memberId: "member" } : null;
  },
}));
vi.mock("@/lib/shop/customer-addresses", () => ({
  getCurrentCustomerId: async () => {
    h.lookups += 1;
    return h.customerId;
  },
}));
vi.mock("@/lib/auth/customer-identity", async (original) => ({
  ...(await original<typeof import("@/lib/auth/customer-identity")>()),
  linkCustomerToAuthUser: async () => {
    h.lookups += 1;
    h.customerId = h.linked;
    return { id: h.linked };
  },
}));

function partnerTable() {
  const filters: ((row: PartnerRow) => boolean)[] = [];
  let patch: Partial<PartnerRow> | null = null;
  const unlike = (p: string) => p.replace(/\\([\\%_])/g, "$1").toLowerCase();
  const matches = () => h.partnerUsers.filter((r) => filters.every((f) => f(r)));
  const q = {
    select: () => q,
    update: (values: Partial<PartnerRow>) => {
      patch = values;
      return q;
    },
    eq: (col: string, v: unknown) => {
      filters.push((r) => (r as Record<string, unknown>)[col] === v);
      return q;
    },
    is: (col: string, v: unknown) => {
      filters.push((r) => ((r as Record<string, unknown>)[col] ?? null) === v);
      return q;
    },
    ilike: (col: string, pattern: string) => {
      filters.push((r) => String((r as Record<string, unknown>)[col] ?? "").toLowerCase() === unlike(pattern));
      return q;
    },
    maybeSingle: async () => {
      h.lookups += 1;
      return { data: matches()[0] ?? null, error: null };
    },
    then: (resolve: (v: { data: null; error: null }) => void) => {
      if (patch) for (const r of matches()) Object.assign(r, patch);
      resolve({ data: null, error: null });
    },
  };
  return q;
}
vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from: (table: string) => {
      if (table !== "partner_users") throw new Error(`no table ${table} in this test`);
      return partnerTable();
    },
    rpc: async (fn: string, args: Record<string, unknown>) => {
      const wire = JSON.parse(JSON.stringify(args)) as Record<string, unknown>;
      if (fn === "rate_limit_hit") {
        h.rateCalls.push({ bucket: String(wire.p_bucket), key: String(wire.p_key) });
        const key = `${wire.p_bucket}|${wire.p_key}`;
        const n = (h.hits.get(key) ?? 0) + 1;
        h.hits.set(key, n);
        return { data: n > Number(wire.p_max), error: null };
      }
      if (h.onRpc) await h.onRpc(fn);
      if (h.failOnce.delete(fn)) return { data: null, error: { message: `timeout in ${fn}` } };
      if (h.broken.has(fn)) return { data: null, error: { message: `Could not find the function public.${fn}`, code: "PGRST202" } };
      const impl = (h.db.rpc as Record<string, (a: Record<string, unknown>) => unknown>)[fn];
      if (!impl) return { data: null, error: { message: `no ${fn}` } };
      try {
        return { data: JSON.parse(JSON.stringify(impl(wire) ?? null)), error: null };
      } catch (e) {
        return { data: null, error: { message: (e as Error).message } };
      }
    },
  }),
}));

const actions = await import("../star-catch-actions");
const { startStarCatch, finishStarCatch, claimStarCatchRuns, readStarCatchBoard, saveStarCatchName, setStarCatchHidden } = actions;

const ACTIONS_FILE = join(process.cwd(), "app/[lang]/explore/star-catch-actions.ts");
const OTHER_GUEST = "B".repeat(43);
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const finishes = () => (h.db.calls as Call[]).filter((c) => c.name === "star_catch_finish");
const runOf = (id: string) => h.db.runs.get(id) as Record<string, unknown>;

const DAY_MS = 24 * 60 * 60 * 1000;

function signIn(customer: Customer | null, staff = false, partner: PartnerStatus | null = null, signedInDaysAgo = 0) {
  const id = customer ? `auth-${customer.id}` : "auth-nobody";
  h.user = {
    id,
    email: customer?.email ?? "nobody@x.test",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    last_sign_in_at: new Date(Date.now() - signedInDaysAgo * DAY_MS).toISOString(),
  };
  h.staff = staff;
  h.partnerUsers = h.partnerUsers.filter((p) => p.auth_user_id !== id);
  if (partner) {
    h.partnerUsers.push({ id: `p-${id}`, auth_user_id: id, email: h.user.email, application_status: partner, partner_id: null });
  }
  h.customerId = customer?.id ?? null;
  if (customer && !h.customers.some((c) => c.id === customer.id)) h.customers.push({ ...customer, auth_user_id: id });
}

function signOut() {
  h.user = null;
  h.staff = false;
  h.customerId = null;
}

const stored = (id: string) => h.customers.find((c) => c.id === id)!;

function aimed(seed: number, field: FieldId, opts: { dx?: number; dy?: number; until?: number; reaction?: number } = {}): number[] {
  const { dx = 7, dy = 7, until = 59000, reaction = 350 } = opts;
  const round = createRound(RULES, seed, field);
  const { w, h: fh } = FIELDS[field];
  const plan = round.stars
    .filter((s) => s.kind !== "rainbow")
    .map((s) => {
      const t = Math.min(s.spawnMs + reaction, s.endMs - 1);
      const e = t - s.spawnMs;
      return { t, x: Math.min(w, Math.max(0, starX(s, e) + dx)), y: Math.min(fh, Math.max(0, starY(s, e) + dy)) };
    })
    .filter((p) => p.t < until)
    .sort((p, q) => p.t - q.t);
  const taps: number[] = [];
  for (const p of plan) if (tap(round, p.t, p.x, p.y)) taps.push(p.t, p.x, p.y);
  return taps;
}

async function startedRound(field: FieldId = "wide") {
  const r = await startStarCatch({ field, sim: SIM_VERSION, lang: "en-US" });
  if (r.state !== "started") throw new Error(`not started: ${r.state}`);
  return r;
}

beforeEach(() => {
  h.now = Date.parse("2026-12-21T04:00:00Z");
  h.seed = 20261221;
  h.enabled = true;
  h.customers = [];
  h.jar = new Map();
  h.cookieSets = [];
  h.hits = new Map();
  h.rateCalls = [];
  h.broken = new Set();
  h.failOnce = new Set();
  h.onRpc = null;
  h.adminUsers = [];
  h.partnerUsers = [];
  h.lookups = 0;
  signOut();
  h.db = createStarCatchDb({
    now: () => h.now,
    drawSeed: () => h.seed,
    customers: () => h.customers,
    enabled: () => h.enabled,
    adminUsers: () => h.adminUsers,
    partnerUsers: () => h.partnerUsers,
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const IVAN: Customer = { id: "aaaaaaaa-0000-4000-8000-000000000001", email: "ivan@x.test", first_name: "Ivan", last_name: "Yeo" };
const MEI: Customer = { id: "aaaaaaaa-0000-4000-8000-000000000002", email: "mei@x.test", first_name: "Mei", last_name: "Tan" };
const NAMELESS: Customer = { id: "aaaaaaaa-0000-4000-8000-000000000003", email: "n@x.test", first_name: null, last_name: null };

describe("startStarCatch", () => {
  it("a guest gets a round, an httpOnly 30-day cookie, and the database keeps only its hash", async () => {
    const r = await startedRound("tall");
    expect(r).toMatchObject({ state: "started", seed: h.seed, field: "tall", durationMs: 60000, guest: true, best: null });
    expect(h.cookieSets).toHaveLength(1);
    const { name, value, options } = h.cookieSets[0];
    expect(name).toBe("mp_sc_guest");
    expect(value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(options).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/", maxAge: 30 * 24 * 60 * 60 });
    const row = runOf(r.runId);
    expect(row.guest_key_hash).toBe(sha(value));
    expect(row.customer_id).toBeNull();
    expect(row.deadline_at).toBe(h.now + 128000);
    expect(JSON.stringify([...h.db.runs.values()])).not.toContain(value);
  });

  it("a returning guest keeps their key; a Customer gets no cookie", async () => {
    const first = await startedRound();
    const key = h.jar.get("mp_sc_guest");
    const second = await startedRound();
    expect(h.cookieSets).toHaveLength(1);
    expect(runOf(second.runId).guest_key_hash).toBe(runOf(first.runId).guest_key_hash);
    expect(h.jar.get("mp_sc_guest")).toBe(key);
    h.jar.clear();
    signIn(IVAN);
    const mine = await startedRound();
    expect(mine.guest).toBe(false);
    expect(runOf(mine.runId).customer_id).toBe(IVAN.id);
    expect(h.cookieSets).toHaveLength(1);
  });

  it("Staff play under a guest key and never as a Customer", async () => {
    signIn(IVAN, true);
    const r = await startedRound();
    expect(r.guest).toBe(true);
    expect(runOf(r.runId).customer_id).toBeNull();
  });

  it.each([
    ["no input", undefined],
    ["a string", "wide"],
    ["an unknown field", { field: "square", sim: SIM_VERSION, lang: "en-US" }],
    ["a field that is not a string", { field: ["wide"], sim: SIM_VERSION, lang: "en-US" }],
    ["a fractional sim", { field: "wide", sim: SIM_VERSION + 0.5, lang: "en-US" }],
    ["a sim as text", { field: "wide", sim: String(SIM_VERSION), lang: "en-US" }],
  ])("refuses %s", async (_label, input) => {
    expect(await startStarCatch(input as never)).toEqual({ state: "rejected" });
    expect(h.db.runs.size).toBe(0);
  });

  it("another sim version is stale", async () => {
    expect(await startStarCatch({ field: "wide", sim: SIM_VERSION + 1, lang: "en-US" })).toEqual({ state: "stale" });
    expect(await startStarCatch({ field: "wide", sim: 1, lang: "en-US" })).toEqual({ state: "stale" });
    expect(h.db.runs.size).toBe(0);
  });

  it("switched off, busy after three open rounds, busy past the start limits", async () => {
    h.enabled = false;
    expect(await startStarCatch({ field: "wide", sim: SIM_VERSION, lang: "en-US" })).toEqual({ state: "off" });
    expect(h.db.runs.size).toBe(0);
    expect(h.cookieSets).toEqual([]);
    expect(h.jar.size).toBe(0);
    h.enabled = true;
    signIn(IVAN);
    for (let i = 0; i < 3; i += 1) await startedRound();
    expect(await startStarCatch({ field: "wide", sim: SIM_VERSION, lang: "en-US" })).toEqual({ state: "busy" });
    signIn(MEI);
    h.hits.set(`star-catch-start-ip|${h.ip}`, 40);
    expect(await startStarCatch({ field: "wide", sim: SIM_VERSION, lang: "en-US" })).toEqual({ state: "busy" });
    h.hits.clear();
    h.hits.set(`star-catch-start-owner|${MEI.id}`, 12);
    expect(await startStarCatch({ field: "wide", sim: SIM_VERSION, lang: "en-US" })).toEqual({ state: "busy" });
  });

  it("a cookie-less start mints a key only within 10 new keys per IP in 10 minutes", async () => {
    for (let i = 0; i < 10; i += 1) {
      h.jar.clear();
      await startedRound();
    }
    h.jar.clear();
    expect(await startStarCatch({ field: "wide", sim: SIM_VERSION, lang: "en-US" })).toEqual({ state: "busy" });
    expect(h.cookieSets).toHaveLength(10);
    expect(h.db.runs.size).toBe(10);
    expect(h.rateCalls.some((c) => c.bucket.startsWith("star-catch-start-owner"))).toBe(false);
  });

  it("over the IP limit nothing else is counted, minted or written", async () => {
    h.hits.set(`star-catch-start-ip|${h.ip}`, 40);
    expect(await startStarCatch({ field: "wide", sim: SIM_VERSION, lang: "en-US" })).toEqual({ state: "busy" });
    expect(h.rateCalls).toEqual([{ bucket: "star-catch-start-ip", key: h.ip }]);
    expect(h.cookieSets).toHaveLength(0);
    expect(h.db.calls).toEqual([]);
  });

  it("a guest who keeps the cookie is held to three open rounds, 12 starts in 10 minutes and 200 a day", async () => {
    await startedRound();
    const owner = `g:${sha(h.jar.get("mp_sc_guest")!)}`;
    await startedRound();
    await startedRound();
    expect(await startStarCatch({ field: "wide", sim: SIM_VERSION, lang: "en-US" })).toEqual({ state: "busy" });
    expect(h.cookieSets).toHaveLength(1);
    h.now += 129000;
    expect((await startStarCatch({ field: "wide", sim: SIM_VERSION, lang: "en-US" })).state).toBe("started");
    expect(h.hits.get(`star-catch-start-owner|${owner}`)).toBe(4);
    h.hits.set(`star-catch-start-owner|${owner}`, 12);
    expect(await startStarCatch({ field: "wide", sim: SIM_VERSION, lang: "en-US" })).toEqual({ state: "busy" });
    h.hits.delete(`star-catch-start-owner|${owner}`);
    h.hits.set(`star-catch-start-owner-day|${owner}`, 200);
    expect(await startStarCatch({ field: "wide", sim: SIM_VERSION, lang: "en-US" })).toEqual({ state: "busy" });
    expect(h.rateCalls.filter((c) => c.bucket === "star-catch-start-new-ip")).toHaveLength(1);
  });

  it("a missing database function is unavailable, never a throw", async () => {
    h.broken.add("star_catch_start");
    expect(await startStarCatch({ field: "wide", sim: SIM_VERSION, lang: "en-US" })).toEqual({ state: "unavailable" });
    expect(h.cookieSets).toHaveLength(0);
  });
});

describe("finishStarCatch: the verdict is the server's replay", () => {
  it("an honest round scores what the replay says, stored once", async () => {
    signIn(IVAN);
    const r = await startedRound();
    const taps = aimed(r.seed, "wide");
    h.now += 61000;
    const done = await finishStarCatch({ runId: r.runId, taps });
    const expected = replay(RULES, r.seed, "wide", taps)!.result;
    expect(done).toMatchObject({ state: "done", result: expected, guest: false, onBoard: true, shownAs: "Ivan Y.", needsName: false });
    expect(expected.score).toBeGreaterThan(1000);
    const row = runOf(r.runId);
    expect(row.score).toBe(expected.score);
    expect(row.taps_sha256).toBe(sha(`[${taps.join(",")}]`));
    expect(row.eligible).toBe(true);
  });

  it("ignores a forged score and every other extra field", async () => {
    signIn(IVAN);
    const r = await startedRound();
    const taps = aimed(r.seed, "wide", { until: 20000 });
    h.now += 30000;
    const forged = {
      runId: r.runId,
      taps,
      score: 999999,
      total: 999999,
      result: { score: 999999 },
      stats: { score: 999999 },
      customerId: MEI.id,
      p_customer_id: MEI.id,
      guestHash: sha(OTHER_GUEST),
      name: "Mallory",
    };
    const done = await finishStarCatch(forged as never);
    const expected = replay(RULES, r.seed, "wide", taps)!.result.score;
    expect(done.state === "done" && done.result.score).toBe(expected);
    expect(runOf(r.runId).score).toBe(expected);
    expect(JSON.stringify(h.db.calls)).not.toContain("999999");
    expect(JSON.stringify(h.db.calls)).not.toContain(MEI.id);
    expect(JSON.stringify(h.db.calls)).not.toContain("Mallory");
  });

  it("taps recorded on one seed score what the replay of another run's seed says", async () => {
    signIn(IVAN);
    h.seed = 111;
    const a = await startedRound();
    h.seed = 222;
    const b = await startedRound();
    const recorded = aimed(a.seed, "wide", { reaction: 600 }).filter((_, i, all) => {
      const k = i - (i % 3);
      return k === 0 || all[k] - all[k - 3] >= 260;
    });
    const onA = replay(RULES, a.seed, "wide", recorded);
    const onB = replay(RULES, b.seed, "wide", recorded);
    expect(onA).not.toBeNull();
    expect(onB).not.toBeNull();
    h.now += 61000;
    const done = await finishStarCatch({ runId: b.runId, taps: recorded });
    expect(done.state === "done" && done.result.score).toBe(onB!.result.score);
    expect(onB!.result.score).toBeLessThan(onA!.result.score);
  });

  it("a second finish with the same taps gets the stored result; with other taps it is rejected", async () => {
    signIn(IVAN);
    const r = await startedRound();
    const taps = aimed(r.seed, "wide");
    h.now += 61000;
    const first = await finishStarCatch({ runId: r.runId, taps });
    const again = await finishStarCatch({ runId: r.runId, taps });
    expect(again).toEqual(first);
    expect(await finishStarCatch({ runId: r.runId, taps: taps.slice(3) })).toEqual({ state: "rejected" });
    expect(await finishStarCatch({ runId: r.runId, taps: [] })).toEqual({ state: "rejected" });
    expect(finishes()).toHaveLength(1);
    h.now += 3600000;
    expect(await finishStarCatch({ runId: r.runId, taps })).toEqual(first);
  });

  it("six finishes at once store one result and all answer it", async () => {
    signIn(IVAN);
    const r = await startedRound();
    const taps = aimed(r.seed, "wide");
    h.now += 61000;
    const all = await Promise.all(Array.from({ length: 6 }, () => finishStarCatch({ runId: r.runId, taps })));
    expect(new Set(all.map((x) => JSON.stringify(x))).size).toBe(1);
    expect(all[0].state).toBe("done");
  });

  describe("step 1: the shape of the input", () => {
    const sparse = (): number[] => {
      const a = new Array<number>(3);
      a[0] = 1000;
      a[2] = 300;
      return a;
    };
    it.each<[string, () => unknown]>([
      ["no input", () => undefined],
      ["input as a string", () => "run"],
      ["input as an array", () => [1, 2, 3]],
      ["a run id that is not a UUID", () => ({ runId: "run-1", taps: [] })],
      ["a run id with SQL in it", () => ({ runId: "00000000-0000-4000-8000-000000000000' or '1'='1", taps: [] })],
      ["a run id that is a number", () => ({ runId: 5, taps: [] })],
      ["taps as a string", () => ({ runId: "@", taps: "1000,400,300" })],
      ["taps as null", () => ({ runId: "@", taps: null })],
      ["taps missing", () => ({ runId: "@" })],
      ["a hole in the taps", () => ({ runId: "@", taps: sparse() })],
      ["NaN", () => ({ runId: "@", taps: [NaN, 400, 300] })],
      ["Infinity", () => ({ runId: "@", taps: [Infinity, 400, 300] })],
      ["1.5", () => ({ runId: "@", taps: [1000.5, 400, 300] })],
      ["an unsafe integer", () => ({ runId: "@", taps: [2 ** 53, 400, 300] })],
      ["a string inside", () => ({ runId: "@", taps: ["1000", 400, 300] })],
      ["null inside", () => ({ runId: "@", taps: [null, 400, 300] })],
      ["a nested array", () => ({ runId: "@", taps: [[1000], 400, 300] })],
      ["a BigInt", () => ({ runId: "@", taps: [BigInt(1000), 400, 300] })],
      ["an object with a length", () => ({ runId: "@", taps: { length: 3, 0: 1000, 1: 400, 2: 300 } })],
      ["a length that is not a multiple of 3", () => ({ runId: "@", taps: [1000, 400, 300, 2000] })],
      ["more than 1,800 numbers", () => ({ runId: "@", taps: Array.from({ length: 1803 }, (_, i) => i) })],
    ])("rejects %s, and never reaches the database", async (_label, make) => {
      signIn(IVAN);
      const r = await startedRound();
      h.now += 61000;
      const raw = make();
      const input =
        raw && typeof raw === "object" && !Array.isArray(raw) && (raw as { runId?: unknown }).runId === "@" ? { ...raw, runId: r.runId } : raw;
      const before = (h.db.calls as Call[]).length;
      expect(await finishStarCatch(input as never)).toEqual({ state: "rejected" });
      expect((h.db.calls as Call[]).slice(before)).toEqual([]);
      expect(runOf(r.runId).status).toBe("open");
    });
  });

  it("step 2: past the finish limit it is unavailable (the client retries)", async () => {
    signIn(IVAN);
    const r = await startedRound();
    h.now += 61000;
    h.hits.set(`star-catch-finish-ip|${h.ip}`, 80);
    expect(await finishStarCatch({ runId: r.runId, taps: [] })).toEqual({ state: "unavailable" });
    expect(finishes()).toHaveLength(0);
  });

  it("step 3: no Customer and no valid cookie is rejected", async () => {
    const r = await startedRound();
    h.now += 61000;
    h.jar.clear();
    expect(await finishStarCatch({ runId: r.runId, taps: [] })).toEqual({ state: "rejected" });
    h.jar.set("mp_sc_guest", "not-a-key");
    expect(await finishStarCatch({ runId: r.runId, taps: [] })).toEqual({ state: "rejected" });
    expect(finishes()).toHaveLength(0);
  });

  it("step 4: someone else's round, or no such round, is rejected", async () => {
    const r = await startedRound();
    h.now += 61000;
    const key = h.jar.get("mp_sc_guest")!;
    h.jar.set("mp_sc_guest", OTHER_GUEST);
    expect(await finishStarCatch({ runId: r.runId, taps: [] })).toEqual({ state: "rejected" });
    h.jar.set("mp_sc_guest", key);
    signIn(IVAN);
    expect(await finishStarCatch({ runId: r.runId, taps: [] })).toEqual({ state: "rejected" });
    signOut();
    expect(await finishStarCatch({ runId: "00000000-0000-4000-8000-000000000000", taps: [] })).toEqual({ state: "rejected" });
    expect(finishes()).toHaveLength(0);
    expect(runOf(r.runId).status).toBe("open");
  });

  it("step 6: a round of another sim version is stale", async () => {
    signIn(IVAN);
    const r = await startedRound();
    runOf(r.runId).sim_version = 1;
    h.now += 61000;
    expect(await finishStarCatch({ runId: r.runId, taps: [] })).toEqual({ state: "stale" });
  });

  it("step 7: past the deadline it is expired", async () => {
    signIn(IVAN);
    const r = await startedRound();
    h.now += 128001;
    expect(await finishStarCatch({ runId: r.runId, taps: aimed(r.seed, "wide") })).toEqual({ state: "expired" });
    expect(runOf(r.runId).status).toBe("open");
  });

  it("step 8: a tap later than the database clock allows is rejected; 250 ms of drift is not", async () => {
    signIn(IVAN);
    const r = await startedRound();
    const taps = aimed(r.seed, "wide", { until: 30000 });
    const last = taps[taps.length - 3];
    h.now += last - 251;
    expect(await finishStarCatch({ runId: r.runId, taps })).toEqual({ state: "rejected" });
    expect(finishes()).toHaveLength(0);
    h.now += 1;
    expect((await finishStarCatch({ runId: r.runId, taps })).state).toBe("done");
  });

  describe("step 9: taps the simulation refuses", () => {
    it.each<[string, (seedTaps: number[]) => number[]]>([
      ["out of order", (t) => [t[3], t[4], t[5], t[0], t[1], t[2]]],
      ["two taps 10 ms apart", () => [5000, 100, 100, 5010, 900, 700]],
      ["the same moment twice", () => [5000, 100, 100, 5000, 900, 700]],
      ["right of the field", () => [5000, 1601, 400]],
      ["below the field", () => [5000, 400, 801]],
      ["a negative x", () => [5000, -1, 400]],
      ["a negative time", () => [-1, 400, 400]],
      ["after the round", () => [60000, 400, 400]],
      ["inside the 250 ms after an empty tap", () => [5000, 0, 0, 5100, 1600, 800]],
      ["601 taps", () => Array.from({ length: 601 }, (_, i) => [i * 25, 1600, i % 2 ? 0 : 800]).flat()],
    ])("rejects %s", async (_label, make) => {
      signIn(IVAN);
      h.seed = 424242;
      const r = await startedRound();
      h.now += 61000;
      const taps = make(aimed(r.seed, "wide"));
      expect(replay(RULES, r.seed, "wide", taps)).toBeNull();
      expect(await finishStarCatch({ runId: r.runId, taps })).toEqual({ state: "rejected" });
      expect(finishes()).toHaveLength(0);
    });
  });

  it("two finishes at once with different legal taps: one done, one rejected, and the stored total is the winner's", async () => {
    signIn(IVAN);
    const r = await startedRound();
    const full = aimed(r.seed, "wide");
    const part = aimed(r.seed, "wide", { until: 20000 });
    expect(replay(RULES, r.seed, "wide", part)!.result.score).not.toBe(replay(RULES, r.seed, "wide", full)!.result.score);
    h.now += 61000;
    let reads = 0;
    let release: () => void = () => {};
    const bothRead = new Promise<void>((resolve) => (release = resolve));
    h.onRpc = async (fn) => {
      if (fn !== "star_catch_run") return;
      reads += 1;
      if (reads === 2) release();
      await bothRead;
    };
    const [x, y] = await Promise.all([finishStarCatch({ runId: r.runId, taps: full }), finishStarCatch({ runId: r.runId, taps: part })]);
    expect(finishes()).toHaveLength(2);
    expect(x.state).toBe("done");
    expect(y).toEqual({ state: "rejected" });
    const stored = runOf(r.runId).score;
    expect(stored).toBe(replay(RULES, r.seed, "wide", full)!.result.score);
    expect(x.state === "done" && x.result.score).toBe(stored);
  });

  it("the database's own clock check answers early: rejected", async () => {
    signIn(IVAN);
    const r = await startedRound();
    const taps = aimed(r.seed, "wide", { until: 20000 });
    h.now += taps[taps.length - 3] + 100;
    h.onRpc = (fn) => {
      if (fn === "star_catch_finish") h.now -= 1000;
    };
    expect(await finishStarCatch({ runId: r.runId, taps })).toEqual({ state: "rejected" });
    expect(finishes()).toHaveLength(1);
    expect(runOf(r.runId).status).toBe("open");
  });

  it("the database's own deadline answers expired: expired", async () => {
    signIn(IVAN);
    const r = await startedRound();
    const taps = aimed(r.seed, "wide");
    h.now += 127900;
    h.onRpc = (fn) => {
      if (fn === "star_catch_finish") h.now += 200;
    };
    expect(await finishStarCatch({ runId: r.runId, taps })).toEqual({ state: "expired" });
    expect(finishes()).toHaveLength(1);
    expect(runOf(r.runId).status).toBe("open");
  });

  it("a database failure is unavailable and stores nothing", async () => {
    signIn(IVAN);
    const r = await startedRound();
    h.now += 61000;
    h.broken.add("star_catch_finish");
    expect(await finishStarCatch({ runId: r.runId, taps: aimed(r.seed, "wide") })).toEqual({ state: "unavailable" });
    expect(runOf(r.runId).status).toBe("open");
  });
});

describe("what the result screen is told", () => {
  it("a Customer on the board: rank, the row above, the best before, a new best", async () => {
    signIn(MEI);
    const m = await startedRound();
    h.now += 61000;
    await finishStarCatch({ runId: m.runId, taps: aimed(m.seed, "wide") });
    const meiScore = runOf(m.runId).score as number;
    signIn(IVAN);
    const a = await startedRound();
    h.now += 61000;
    const first = await finishStarCatch({ runId: a.runId, taps: aimed(a.seed, "wide", { until: 15000 }) });
    expect(first).toMatchObject({ state: "done", onBoard: true, best: { before: null, isNew: true } });
    expect(first.state === "done" && first.week).toEqual({
      rank: 2,
      best: runOf(a.runId).score,
      above: { name: "Mei T.", score: meiScore },
    });
    const b = await startedRound();
    h.now += 61000;
    const second = await finishStarCatch({ runId: b.runId, taps: aimed(b.seed, "wide", { until: 5000 }) });
    expect(second.state === "done" && second.best.before).toBe(runOf(a.runId).score);
    expect(second.state === "done" && second.best.isNew).toBe(false);
    expect(second.state === "done" && second.week?.best).toBe(runOf(a.runId).score);
  });

  it("a flagged round answers like a clean one, with no place; nothing says flagged", async () => {
    signIn(IVAN);
    const r = await startedRound();
    const taps = aimed(r.seed, "wide", { dx: 0, dy: 0, reaction: 300 });
    h.now += 61000;
    const done = await finishStarCatch({ runId: r.runId, taps });
    expect(runOf(r.runId).flags).not.toBe(0);
    expect(runOf(r.runId).eligible).toBe(false);
    expect(done).toMatchObject({ state: "done", result: replay(RULES, r.seed, "wide", taps)!.result, week: null, onBoard: false });
    expect(Object.keys(done).sort()).toEqual([
      "best",
      "guest",
      "needsName",
      "notCustomer",
      "onBoard",
      "result",
      "shownAs",
      "state",
      "week",
      "wouldRank",
    ]);
    expect(JSON.stringify(done)).not.toMatch(/flag|eligible/i);
  });

  it("a Customer with no first name is asked for one and is not on the board", async () => {
    signIn(NAMELESS);
    const r = await startedRound();
    h.now += 61000;
    expect(await finishStarCatch({ runId: r.runId, taps: aimed(r.seed, "wide") })).toMatchObject({
      state: "done",
      needsName: true,
      onBoard: false,
      shownAs: null,
      week: null,
    });
  });

  it("a guest is told where the round would stand", async () => {
    const r = await startedRound();
    h.now += 61000;
    expect(await finishStarCatch({ runId: r.runId, taps: aimed(r.seed, "wide") })).toMatchObject({
      state: "done",
      guest: true,
      onBoard: false,
      needsName: false,
      wouldRank: { week: 1, all: 1 },
    });
  });
});

describe("claimStarCatchRuns", () => {
  async function guestRound(until = 59000) {
    const r = await startedRound();
    h.now += 61000;
    await finishStarCatch({ runId: r.runId, taps: aimed(r.seed, "wide", { until }) });
    return r;
  }

  it("moves a guest's finished rounds to the Customer once, and clears the cookie", async () => {
    const small = await guestRound(10000);
    const big = await guestRound();
    signIn(IVAN);
    const claimed = await claimStarCatchRuns({ lang: "en-US" });
    expect(claimed).toMatchObject({ state: "claimed", moved: 2, guest: false, onBoard: true, shownAs: "Ivan Y." });
    expect(claimed.state === "claimed" && claimed.result.score).toBe(runOf(big.runId).score);
    expect(runOf(small.runId).customer_id).toBe(IVAN.id);
    expect(runOf(small.runId).guest_key_hash).toBeNull();
    expect(h.jar.has("mp_sc_guest")).toBe(false);
    expect(await claimStarCatchRuns({ lang: "en-US" })).toEqual({ state: "nothing" });
  });

  it("signed out, no cookie, or Staff: nothing moves", async () => {
    await guestRound();
    expect(await claimStarCatchRuns({ lang: "en-US" })).toEqual({ state: "signed_out" });
    signIn(IVAN, true);
    expect(await claimStarCatchRuns({ lang: "en-US" })).toEqual({ state: "nothing" });
    expect(h.jar.has("mp_sc_guest")).toBe(true);
    signIn(IVAN);
    const key = h.jar.get("mp_sc_guest")!;
    h.jar.delete("mp_sc_guest");
    expect(await claimStarCatchRuns({ lang: "en-US" })).toEqual({ state: "nothing" });
    h.jar.set("mp_sc_guest", key);
  });

  it("a standing read that fails once is tried again, so the player still sees the claimed round", async () => {
    await guestRound();
    signIn(IVAN);
    h.failOnce.add("star_catch_standing");
    expect(await claimStarCatchRuns({ lang: "en-US" })).toMatchObject({ state: "claimed", moved: 1 });
    expect(h.failOnce.size).toBe(0);
    expect(h.jar.has("mp_sc_guest")).toBe(false);
  });

  it("a claimed round counts from when it was claimed: a better round already on the account is the best before", async () => {
    const guest = await guestRound(10000);
    const key = h.jar.get("mp_sc_guest")!;
    h.jar.delete("mp_sc_guest");
    h.now += 86400000;
    signIn(IVAN);
    const elsewhere = await startedRound();
    h.now += 61000;
    await finishStarCatch({ runId: elsewhere.runId, taps: aimed(elsewhere.seed, "wide") });
    const better = runOf(elsewhere.runId).score as number;
    expect(better).toBeGreaterThan(runOf(guest.runId).score as number);
    h.now += 86400000;
    h.jar.set("mp_sc_guest", key);
    const claimed = await claimStarCatchRuns({ lang: "en-US" });
    expect(claimed).toMatchObject({ state: "claimed", moved: 1, best: { before: better, isNew: false } });
  });

  it("past the read limit a claim is unavailable and moves nothing", async () => {
    const g = await guestRound();
    signIn(IVAN);
    h.hits.set(`star-catch-read-ip|${h.ip}`, 30);
    expect(await claimStarCatchRuns({ lang: "en-US" })).toEqual({ state: "unavailable" });
    expect(runOf(g.runId).customer_id).toBeNull();
    expect(h.jar.has("mp_sc_guest")).toBe(true);
  });

  it("a failure keeps the cookie for the next page load", async () => {
    await guestRound();
    signIn(IVAN);
    h.broken.add("star_catch_claim");
    expect(await claimStarCatchRuns({ lang: "en-US" })).toEqual({ state: "unavailable" });
    expect(h.jar.has("mp_sc_guest")).toBe(true);
  });
});

describe("readStarCatchBoard", () => {
  it("refuses an unknown range", async () => {
    expect(await readStarCatchBoard({ range: "ever" } as never)).toEqual({ state: "rejected" });
    expect(await readStarCatchBoard(undefined as never)).toEqual({ state: "rejected" });
  });

  it("lists the board, the viewer's row and best, and when the week starts again", async () => {
    signIn(MEI);
    const m = await startedRound();
    h.now += 61000;
    await finishStarCatch({ runId: m.runId, taps: aimed(m.seed, "wide") });
    const board = await readStarCatchBoard({ range: "week" });
    expect(board).toMatchObject({ state: "ok", range: "week", players: 1, wouldRank: null });
    expect(board.state === "ok" && board.rows).toEqual([{ rank: 1, name: "Mei T.", score: runOf(m.runId).score, you: true }]);
    expect(board.state === "ok" && board.resetsAt).toBe("2026-12-27T16:00:00.000Z");
    signOut();
    const g = await startedRound();
    h.now += 61000;
    await finishStarCatch({ runId: g.runId, taps: aimed(g.seed, "wide", { until: 5000 }) });
    expect(await readStarCatchBoard({ range: "all" })).toMatchObject({ state: "ok", wouldRank: 2, best: runOf(g.runId).score });
  });

  it("past the read limit the board is unavailable", async () => {
    h.hits.set(`star-catch-read-ip|${h.ip}`, 30);
    expect(await readStarCatchBoard({ range: "all" })).toEqual({ state: "unavailable" });
    expect(h.db.calls).toEqual([]);
  });

  it("a missing table is unavailable", async () => {
    h.broken.add("star_catch_board");
    expect(await readStarCatchBoard({ range: "all" })).toEqual({ state: "unavailable" });
  });
});

describe("no action takes a score, a name, a customer id or a guest hash from the client", () => {
  const FORBIDDEN = /score|total|result|stat|name|customer|guest|hash|owner|flag|eligible|best|rank|seed|stardust/i;
  const EXPECTED: Record<string, string[]> = {
    startStarCatch: ["field", "lang", "sim"],
    finishStarCatch: ["runId", "taps"],
    claimStarCatchRuns: ["lang"],
    readStarCatchBoard: ["range"],
    saveStarCatchName: ["first", "last"],
    setStarCatchHidden: ["hidden"],
  };

  it("reads every exported action's parameters from the source", () => {
    const source = ts.createSourceFile(ACTIONS_FILE, readFileSync(ACTIONS_FILE, "utf8"), ts.ScriptTarget.Latest, true);
    const found: Record<string, string[]> = {};
    for (const node of source.statements) {
      const exported = ts.canHaveModifiers(node) && ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
      if (!exported) continue;
      expect(ts.isVariableStatement(node) || ts.isClassDeclaration(node) || ts.isExportAssignment(node)).toBe(false);
      if (!ts.isFunctionDeclaration(node)) continue;
      expect(node.parameters.length).toBeLessThanOrEqual(1);
      const param = node.parameters[0];
      const type = param?.type;
      expect(type && ts.isTypeLiteralNode(type)).toBe(true);
      found[node.name!.text] = (type as ts.TypeLiteralNode).members.map((m) => (m.name as ts.Identifier).text).sort();
    }
    expect(found).toEqual(EXPECTED);
    for (const names of Object.values(found)) for (const n of names) expect(n).not.toMatch(FORBIDDEN);
    expect(Object.keys(actions).sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  it("every star_catch_ call carries the session's owner and the replay's total, whatever the client sent", async () => {
    signIn(IVAN);
    const r = await startedRound();
    const taps = aimed(r.seed, "wide");
    h.now += 61000;
    await finishStarCatch({ runId: r.runId, taps, score: 1, customerId: MEI.id } as never);
    await readStarCatchBoard({ range: "week", customerId: MEI.id } as never);
    signOut();
    const g = await startedRound();
    h.now += 61000;
    await finishStarCatch({ runId: g.runId, taps: [], guestHash: sha(OTHER_GUEST) } as never);
    const guestHash = sha(h.jar.get("mp_sc_guest")!);
    for (const c of h.db.calls as Call[]) {
      if ("p_customer_id" in c.args) expect([null, IVAN.id]).toContain(c.args.p_customer_id);
      if ("p_guest_key_hash" in c.args) expect([null, guestHash]).toContain(c.args.p_guest_key_hash);
    }
    const scores = finishes().map((c) => c.args.p_score);
    expect(scores).toEqual([replay(RULES, r.seed, "wide", taps)!.result.score, 0]);
  });
});

describe("claimStarCatchRuns, a second time", () => {
  it("even with the old cookie put back, a second claim moves nothing and leaves the rounds where they are", async () => {
    const r = await startedRound();
    h.now += 61000;
    await finishStarCatch({ runId: r.runId, taps: aimed(r.seed, "wide") });
    const key = h.jar.get("mp_sc_guest")!;
    signIn(IVAN);
    expect(await claimStarCatchRuns({ lang: "en-US" })).toMatchObject({ state: "claimed", moved: 1 });
    h.jar.set("mp_sc_guest", key);
    expect(await claimStarCatchRuns({ lang: "en-US" })).toEqual({ state: "nothing" });
    signIn(MEI);
    h.jar.set("mp_sc_guest", key);
    expect(await claimStarCatchRuns({ lang: "en-US" })).toEqual({ state: "nothing" });
    expect(runOf(r.runId).customer_id).toBe(IVAN.id);
    const claims = (h.db.calls as Call[]).filter((c) => c.name === "star_catch_claim");
    expect(claims).toHaveLength(3);
  });
});

const ALPHABET = [
  ..."aZéÅ伟明ம்กิप्रा민مကျော်",
  "\u0300", "\u0301", "\u0302", "\u0BCD", "\u0E34", "\u093E", "\u0489", "\u102C", "\u103A",
  "1", "\u0663", "-", "'", "\u2019", ".", "@", "\uFF20", "!", "\u2800", "\u2605", "$",
  "\u200B", "\u200C", "\u200D", "\u3164", "\u034F", "\uFE0F", "\u00AD", "\uFEFF", "\u202E",
  " ", "\u00A0", "\t",
];

function shapeProblem(v: string): string | null {
  const cps = [...v];
  let prev: "letter" | "mark" | "joiner" | "space" | "punct" | null = null;
  let nonspacing = 0;
  let marks = 0;
  let letters = 0;
  for (let i = 0; i < cps.length; i += 1) {
    const ch = cps[i];
    if (/\p{Nd}/u.test(ch)) return `a digit at ${i}`;
    if (/\p{S}/u.test(ch)) return `a symbol at ${i}`;
    if (/\p{Me}/u.test(ch)) return `an enclosing mark at ${i}`;
    if (ch === "\u200C" || ch === "\u200D") {
      if (prev !== "letter" && prev !== "mark") return `a joiner not after a letter or mark at ${i}`;
      prev = "joiner";
      continue;
    }
    if (/\p{DI}/u.test(ch)) return `a default-ignorable code point at ${i}`;
    if (/\p{L}/u.test(ch)) {
      letters += 1;
      prev = "letter";
      nonspacing = 0;
      marks = 0;
    } else if (/\p{Mn}|\p{Mc}/u.test(ch)) {
      if (prev !== "letter" && prev !== "mark") return `a mark with no letter at ${i}`;
      marks += 1;
      nonspacing = /\p{Mn}/u.test(ch) ? nonspacing + 1 : 0;
      if (nonspacing > 3) return `more than 3 non-spacing marks at ${i}`;
      if (marks > 6) return `more than 6 marks at ${i}`;
      prev = "mark";
    } else if (ch === " ") {
      if (i === 0 || i === cps.length - 1 || prev === "space") return `a stray space at ${i}`;
      prev = "space";
      nonspacing = 0;
      marks = 0;
    } else if (ch === "-" || ch === "'" || ch === "\u2019") {
      prev = "punct";
      nonspacing = 0;
      marks = 0;
    } else return `a code point outside the class at ${i}: U+${ch.codePointAt(0)!.toString(16)}`;
  }
  return letters > 0 ? null : "no letter";
}

function displayProblem(name: string): string | null {
  if (!/^.{1,16}( .\.)?$/u.test(name)) return "not First L. in 16";
  const m = /^(.+) (.)\.$/u.exec(name);
  if (m && !/\p{L}/u.test(m[2])) return "an initial that is not a letter";
  return shapeProblem(m ? m[1] : name);
}

describe("saveStarCatchName", () => {
  const BLANK: Customer = { id: "aaaaaaaa-0000-4000-8000-000000000010", email: "blank@x.test", first_name: null, last_name: null };
  const save = (first: unknown, last: unknown = "") => saveStarCatchName({ first, last } as never);
  const setNames = () => (h.db.calls as Call[]).filter((c) => c.name === "star_catch_set_name");

  it("signed out, a guest with a cookie, Staff or a partner: nothing is written", async () => {
    await startedRound();
    expect(await save("Ivan", "Yeo")).toEqual({ state: "signed_out" });
    signIn(BLANK, true);
    expect(await save("Ivan", "Yeo")).toEqual({ state: "not_customer" });
    signIn(BLANK, false, "approved");
    expect(await save("Ivan", "Yeo")).toEqual({ state: "not_customer" });
    signIn(BLANK, false, "approved", 8);
    expect(await save("Ivan", "Yeo")).toEqual({ state: "not_customer" });
    expect(setNames()).toEqual([]);
    expect(stored(BLANK.id).first_name).toBeNull();
  });

  it.each<[string, unknown, unknown]>([
    ["digits", "Ivan2", ""],
    ["digits in the last name", "Ivan", "Yeo 3"],
    ["an email address", "ivan@x.test", ""],
    ["an email address as the last name", "Ivan", "ivan@x.test"],
    ["a fullwidth at sign", "ivan\uFF20x", ""],
    ["31 characters", "a".repeat(31), ""],
    ["a last name of 31 characters", "Ivan", "b".repeat(31)],
    ["an empty first name", "", "Yeo"],
    ["a first name of spaces", "   ", "Yeo"],
    ["a first name of format characters", "\u200B\u200D", "Yeo"],
    ["punctuation only", "-'", ""],
    ["other punctuation", "Ivan!", ""],
    ["an emoji", "Ivan 🙂", ""],
    ["a number for a name", 42, ""],
    ["a list", ["Ivan"], ""],
    ["no first name at all", undefined, "Yeo"],
    ["a last name that is not text", "Ivan", 7],
  ])("refuses %s, and writes nothing", async (_label, first, last) => {
    signIn(BLANK);
    expect(await save(first, last)).toEqual({ state: "invalid" });
    expect(setNames()).toEqual([]);
    expect(stored(BLANK.id)).toMatchObject({ first_name: null, last_name: null });
  });

  it.each<[string, string, string, string]>([
    ["Chinese", "伟明", "陈", "伟明 陈."],
    ["Tamil (the initial is the first code point, as in SQL)", "முருகன்", "செல்வம்", "முருகன் ச."],
    ["accented Latin", "Zoë", "Ångström", "Zoë Å."],
    ["a hyphen", "Mary-Jane", "Watson-Lee", "Mary-Jane W."],
    ["apostrophes", "D'Arcy", "O\u2019Neill", "D'Arcy O."],
    ["a space inside", "Hui Min", "Tan", "Hui Min T."],
    ["30 characters each", "y".repeat(30), "z".repeat(30), `${"y".repeat(16)} Z.`],
    ["no last name", "Kai", "", "Kai"],
    ["spaces around", "  Kai  ", "  Lim ", "Kai L."],
  ])("accepts %s and answers the name the board shows", async (_label, first, last, shown) => {
    signIn(BLANK);
    const reply = await save(first, last);
    expect(reply).toEqual({ state: "saved", shownAs: shown, week: null, onBoard: false });
    expect(stored(BLANK.id).first_name).toBe(first.trim());
    expect(stored(BLANK.id).last_name).toBe(last.trim() === "" ? null : last.trim());
  });

  it("with a round this week, the reply places them: rank, best and the row above, on the board", async () => {
    signIn(MEI);
    const m = await startedRound();
    h.now += 61000;
    await finishStarCatch({ runId: m.runId, taps: aimed(m.seed, "wide") });
    signIn(BLANK);
    const r = await startedRound();
    h.now += 61000;
    const done = await finishStarCatch({ runId: r.runId, taps: aimed(r.seed, "wide", { until: 20000 }) });
    expect(done).toMatchObject({ state: "done", needsName: true, onBoard: false });
    const reply = await save("Nadia", "Rahman");
    expect(reply).toEqual({
      state: "saved",
      shownAs: "Nadia R.",
      week: { rank: 2, best: runOf(r.runId).score, above: { name: "Mei T.", score: runOf(m.runId).score } },
      onBoard: true,
    });
    const board = await readStarCatchBoard({ range: "week" });
    expect(board.state === "ok" && board.rows.find((row) => row.you)).toMatchObject({ rank: 2, name: "Nadia R." });
  });

  it("a hidden Customer who names themselves is told they are not on the board", async () => {
    signIn(BLANK);
    const r = await startedRound();
    h.now += 61000;
    await finishStarCatch({ runId: r.runId, taps: aimed(r.seed, "wide") });
    expect(await setStarCatchHidden({ hidden: true })).toEqual({ state: "saved", hidden: true });
    expect(await save("Nadia", "")).toEqual({ state: "saved", shownAs: "Nadia", week: null, onBoard: false });
  });

  it.each<[string, Partial<Customer>, string, string, Partial<Customer>, string]>([
    ["a first name", { first_name: "Ivan" }, "Mallory", "Evil", { first_name: "Ivan", last_name: "Evil" }, "Ivan E."],
    ["a last name", { last_name: "Yeo" }, "Mallory", "Evil", { first_name: "Mallory", last_name: "Yeo" }, "Mallory Y."],
    ["both", { first_name: "Ivan", last_name: "Yeo" }, "Mallory", "Evil", { first_name: "Ivan", last_name: "Yeo" }, "Ivan Y."],
  ])("never overwrites %s already on the account", async (_label, has, first, last, after, shown) => {
    const c = { ...BLANK, ...has };
    signIn(c);
    expect(await save(first, last)).toMatchObject({ state: "saved", shownAs: shown });
    expect(stored(c.id)).toMatchObject(after);
    expect(stored(c.id).email).toBe(BLANK.email);
  });

  it("an empty last name leaves the stored last name alone, and a later save fills it once", async () => {
    signIn(BLANK);
    await save("Kai", "");
    expect(stored(BLANK.id)).toMatchObject({ first_name: "Kai", last_name: null });
    await save("Other", "Tan");
    expect(stored(BLANK.id)).toMatchObject({ first_name: "Kai", last_name: "Tan" });
    await save("Other", "Lim");
    expect(stored(BLANK.id)).toMatchObject({ first_name: "Kai", last_name: "Tan" });
  });

  it("5 valid saves in 10 minutes per Customer; mistypes never count; the 6th valid save is unavailable and writes nothing", async () => {
    signIn(BLANK);
    for (let i = 0; i < 8; i += 1) expect((await save(`Kai${i}`, "")).state).toBe("invalid");
    expect(h.rateCalls.filter((c) => c.bucket === "star-catch-name")).toEqual([]);
    for (let i = 0; i < 5; i += 1) expect((await save("Kai", "")).state).toBe("saved");
    expect((await save("Kai2", "")).state).toBe("invalid");
    h.customers.find((c) => c.id === BLANK.id)!.first_name = null;
    expect(await save("Kai", "")).toEqual({ state: "unavailable" });
    expect(stored(BLANK.id).first_name).toBeNull();
    expect(setNames()).toHaveLength(5);
    expect(h.rateCalls.filter((c) => c.bucket === "star-catch-name").every((c) => c.key === BLANK.id)).toBe(true);
    signIn(NAMELESS);
    expect(await save("Nadia", "")).toMatchObject({ state: "saved", shownAs: "Nadia" });
  });

  it("a database failure is unavailable, never a throw", async () => {
    signIn(BLANK);
    h.broken.add("star_catch_set_name");
    expect(await save("Kai", "")).toEqual({ state: "unavailable" });
  });

  it("for any sequence of saves over a mixed alphabet: first accepted value wins, accepted names keep the rules, refused ones write nothing", async () => {
    const text = fc.array(fc.constantFrom(...ALPHABET), { maxLength: 34 }).map((a) => a.join(""));
    const named = fc.constantFrom("Ivan", "Mei", "Tan");
    function keepsTheRules(v: string) {
      expect([...v].length).toBeGreaterThanOrEqual(1);
      expect([...v].length).toBeLessThanOrEqual(30);
      expect(v).not.toMatch(/[@\uFF20\uFE6B]/);
      expect(v).toBe(v.trim());
      expect(shapeProblem(v), v).toBeNull();
    }
    let accepted = 0;
    await fc.assert(
      fc.asyncProperty(
        fc.option(named, { nil: null }),
        fc.option(named, { nil: null }),
        fc.array(fc.record({ first: fc.oneof(text, named), last: fc.oneof(text, fc.constant("")) }), { maxLength: 12 }),
        async (first0, last0, saves) => {
          h.customers = [];
          const c: Customer = { ...BLANK, first_name: first0, last_name: last0 };
          signIn(c);
          let first: string | null = first0;
          let last: string | null = last0;
          for (const s of saves) {
            h.hits = new Map();
            const writes = setNames().length;
            const reply = await save(s.first, s.last);
            const now = stored(c.id);
            if (reply.state === "invalid") {
              expect(setNames().length).toBe(writes);
              expect(now).toMatchObject({ first_name: first, last_name: last });
              continue;
            }
            expect(reply.state).toBe("saved");
            accepted += 1;
            if (first === null) {
              expect(now.first_name).not.toBeNull();
              keepsTheRules(now.first_name!);
              first = now.first_name;
            }
            expect(now.first_name).toBe(first);
            if (last === null && now.last_name !== null) {
              keepsTheRules(now.last_name);
              last = now.last_name;
            }
            expect(now.last_name).toBe(last);
          }
        },
      ),
      { numRuns: 300 },
    );
    expect(accepted).toBeGreaterThan(0);
  });

  it.each<[string, string, string]>([
    ["a Hangul filler", "\u3164", ""],
    ["a Hangul choseong filler", "\u115F", ""],
    ["a Hangul jungseong filler", "\u1160", ""],
    ["a halfwidth Hangul filler", "\uFFA0", ""],
    ["a Hangul filler after a letter", "Kai\u3164", ""],
    ["a Hangul filler as the last name", "Kai", "\u3164"],
    ["fifteen enclosing marks", `Z${"\u0489".repeat(15)}`, ""],
    ["one enclosing mark", "Z\u0489", ""],
    ["four stacked marks", "Z\u0300\u0301\u0302\u0303", ""],
    ["stacked marks in the last name", "Kai", "Z\u0300\u0301\u0302\u0303\u0304"],
    ["a combining grapheme joiner", "A\u034F", ""],
    ["a variation selector", "A\uFE00", ""],
    ["an emoji variation selector", "A\uFE0F", ""],
    ["a zero-width space inside", "Na\u200Bdia", ""],
    ["a byte order mark inside", "Na\uFEFFdia", ""],
    ["a leading joiner", "\u200DNadia", ""],
    ["a doubled joiner", "Na\u200D\u200Ddia", ""],
    ["a joiner after a space", "Nadia \u200DLee", ""],
    ["only joiners", "\u200C\u200D", ""],
    ["a soft hyphen inside", "Na\u00ADdia", ""],
  ])("refuses %s, and writes nothing", async (_label, first, last) => {
    signIn(BLANK);
    expect(await save(first, last)).toEqual({ state: "invalid" });
    expect(setNames()).toEqual([]);
    expect(stored(BLANK.id)).toMatchObject({ first_name: null, last_name: null });
  });

  it.each<[string, string, string, string]>([
    ["Thai", "สมชาย", "ศิริพร", "สมชาย ศ."],
    ["Thai with two marks on one letter", "ศิริพร", "", "ศิริพร"],
    ["Hindi", "प्रिया", "शर्मा", "प्रिया श."],
    ["Vietnamese, composed", "Nguyễn", "Văn", "Nguyễn V."],
    ["Vietnamese, decomposed", "Nguyễn".normalize("NFD"), "", "Nguyễn".normalize("NFD")],
    ["Korean", "민준", "김", "민준 김."],
    ["Arabic", "محمد", "علي", "محمد ع."],
    ["three non-spacing marks in a row", "Za\u0300\u0301\u0302", "", "Za\u0300\u0301\u0302"],
    ["Burmese, Kyaw", "ကျော်", "", "ကျော်"],
    ["Burmese, Myo", "မျိုး", "", "မျိုး"],
    ["Burmese, Phyo", "ဖြိုး", "", "ဖြိုး"],
    ["Burmese, Myaw (five marks)", "မျှော်", "", "မျှော်"],
    ["Khmer", "សុខា", "", "សុខា"],
    ["Bengali", "প্রিয়া", "", "প্রিয়া"],
    ["Malayalam", "ശ്രീജ", "", "ശ്രീജ"],
    ["Sinhala, Sri (a joiner)", "ශ්\u200Dරී", "", "ශ්\u200Dරී"],
    ["Sinhala, Prasad (a joiner)", "ප්\u200Dරසාද්", "", "ප්\u200Dරසාද්"],
    ["Persian, Alireza (a non-joiner)", "علی\u200Cرضا", "", "علی\u200Cرضا"],
    ["Telugu, Ram (a final non-joiner)", "రామ్\u200C", "", "రామ్\u200C"],
    ["a joiner between Latin letters", "Na\u200Ddia", "", "Na\u200Ddia"],
  ])("accepts %s", async (_label, first, last, shown) => {
    signIn(BLANK);
    expect(await save(first, last)).toEqual({ state: "saved", shownAs: shown, week: null, onBoard: false });
    expect(stored(BLANK.id).first_name).toBe(first);
  });

  it("past 30 calls in 10 minutes from one IP, unavailable before any sign-in, Customer or partner lookup", async () => {
    signIn(BLANK);
    h.hits.set(`star-catch-name-ip|${h.ip}`, 30);
    h.lookups = 0;
    expect(await save("Kai", "")).toEqual({ state: "unavailable" });
    expect(h.lookups).toBe(0);
    expect(h.db.calls).toEqual([]);
    h.hits.set(`star-catch-hide-ip|${h.ip}`, 30);
    expect(await setStarCatchHidden({ hidden: true })).toEqual({ state: "unavailable" });
    expect(h.lookups).toBe(0);
    expect(h.db.calls).toEqual([]);
    h.hits.clear();
    expect((await save("Kai", "")).state).toBe("saved");
  });
});

describe("setStarCatchHidden", () => {
  const hiddenCalls = () => (h.db.calls as Call[]).filter((c) => c.name === "star_catch_set_hidden");

  async function onTheBoard(c: Customer) {
    signIn(c);
    const r = await startedRound();
    h.now += 61000;
    await finishStarCatch({ runId: r.runId, taps: aimed(r.seed, "wide") });
  }

  it("signed out, or Staff or an approved partner with no Customer row: nothing is written; a choice that is not true or false is rejected", async () => {
    expect(await setStarCatchHidden({ hidden: true })).toEqual({ state: "signed_out" });
    signIn(null, true);
    expect(await setStarCatchHidden({ hidden: true })).toEqual({ state: "not_customer" });
    signIn(null, false, "approved");
    expect(await setStarCatchHidden({ hidden: true })).toEqual({ state: "not_customer" });
    expect(h.customerId).toBeNull();
    signIn(IVAN);
    for (const bad of [undefined, null, "true", 1, {}]) {
      expect(await setStarCatchHidden({ hidden: bad } as never)).toEqual({ state: "rejected" });
    }
    expect(await setStarCatchHidden(undefined as never)).toEqual({ state: "rejected" });
    expect(hiddenCalls()).toEqual([]);
  });

  it("acts on the caller's own Customer only: a customerId in the input is ignored", async () => {
    await onTheBoard(MEI);
    signIn(IVAN);
    const reply = await setStarCatchHidden({ hidden: true, customerId: MEI.id, p_customer_id: MEI.id } as never);
    expect(reply).toEqual({ state: "saved", hidden: true });
    expect(hiddenCalls().map((c) => c.args.p_customer_id)).toEqual([IVAN.id]);
    expect([...h.db.hidden]).toEqual([IVAN.id]);
    signOut();
    const board = await readStarCatchBoard({ range: "week" });
    expect(board.state === "ok" && board.rows.map((r) => r.name)).toEqual(["Mei T."]);
  });

  it("hide then show: the row leaves the board for another viewer and comes back; the viewer line follows", async () => {
    await onTheBoard(MEI);
    await onTheBoard(IVAN);
    const names = async () => {
      const b = await readStarCatchBoard({ range: "all" });
      return b.state === "ok" ? b.rows.map((r) => r.name).sort() : null;
    };
    signIn(MEI);
    expect(await names()).toEqual(["Ivan Y.", "Mei T."]);
    signIn(IVAN);
    expect(await setStarCatchHidden({ hidden: true })).toEqual({ state: "saved", hidden: true });
    expect(await readStarCatchBoard({ range: "week" })).toMatchObject({ viewer: { kind: "customer", shownAs: "Ivan Y.", hidden: true } });
    signIn(MEI);
    expect(await names()).toEqual(["Mei T."]);
    signOut();
    expect(await names()).toEqual(["Mei T."]);
    signIn(IVAN);
    expect(await setStarCatchHidden({ hidden: false })).toEqual({ state: "saved", hidden: false });
    expect(await readStarCatchBoard({ range: "week" })).toMatchObject({ viewer: { kind: "customer", hidden: false } });
    signIn(MEI);
    expect(await names()).toEqual(["Ivan Y.", "Mei T."]);
  });

  it("20 changes in 10 minutes per Customer, then unavailable; a database failure is unavailable", async () => {
    signIn(IVAN);
    for (let i = 0; i < 20; i += 1) expect((await setStarCatchHidden({ hidden: i % 2 === 0 })).state).toBe("saved");
    expect(await setStarCatchHidden({ hidden: true })).toEqual({ state: "unavailable" });
    expect(hiddenCalls()).toHaveLength(20);
    signIn(MEI);
    h.broken.add("star_catch_set_hidden");
    expect(await setStarCatchHidden({ hidden: true })).toEqual({ state: "unavailable" });
  });
});

describe("Staff and partners: told they are not on the leaderboard", () => {
  it.each<[string, boolean, PartnerStatus | null, number]>([
    ["Staff", true, null, 0],
    ["an approved partner", false, "approved", 0],
    ["an approved partner signed in 8 days ago", false, "approved", 8],
  ])("%s: the result and the board say not_customer, offer no place, and nothing moves onto the board", async (_l, staff, partner, days) => {
    signIn(IVAN, staff, partner, days);
    const r = await startedRound();
    expect(runOf(r.runId).customer_id).toBeNull();
    h.now += 61000;
    const done = await finishStarCatch({ runId: r.runId, taps: aimed(r.seed, "wide") });
    expect(done).toMatchObject({ state: "done", guest: true, notCustomer: true, wouldRank: null, onBoard: false, needsName: false });
    const board = await readStarCatchBoard({ range: "week" });
    expect(board).toMatchObject({ state: "ok", viewer: { kind: "not_customer" }, wouldRank: null, rows: [] });
    expect(await claimStarCatchRuns({ lang: "en-US" })).toEqual({ state: "nothing" });
    expect(runOf(r.runId).customer_id).toBeNull();
  });

  it("a guest and a Customer get their own viewer line", async () => {
    expect(await readStarCatchBoard({ range: "week" })).toMatchObject({ viewer: { kind: "guest" } });
    signIn(NAMELESS);
    expect(await readStarCatchBoard({ range: "week" })).toMatchObject({ viewer: { kind: "customer", shownAs: null, hidden: false } });
  });
});

describe("what a reply may hold: every reply the fake can give", () => {
  const LONG: Customer = {
    id: "aaaaaaaa-0000-4000-8000-000000000020",
    email: "long@x.test",
    first_name: "Bartholomew-Alexander",
    last_name: "Montgomery-Smythe",
  };
  const EMAILISH: Customer = { id: "aaaaaaaa-0000-4000-8000-000000000021", email: "e@x.test", first_name: "eve@x.test", last_name: "a@b.c" };
  const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
  const EMAIL = /[@\uFF20\uFE6B]/;
  const SHOWN = /^.{1,16}( .\.)?$/u;
  const RESULT_KEYS = Object.keys(replay(RULES, 1, "wide", [])!.result).sort();
  const PLACED = ["best", "guest", "needsName", "notCustomer", "onBoard", "result", "shownAs", "week", "wouldRank"];
  const KEYS: Record<string, Record<string, string[]>> = {
    board: {
      ok: ["best", "players", "range", "resetsAt", "rows", "state", "viewer", "wouldRank"],
      rejected: ["state"],
      unavailable: ["state"],
    },
    finish: { done: [...PLACED, "state"], rejected: ["state"], expired: ["state"], stale: ["state"], unavailable: ["state"] },
    claim: { claimed: [...PLACED, "moved", "state"], nothing: ["state"], signed_out: ["state"], unavailable: ["state"] },
    name: {
      saved: ["onBoard", "shownAs", "state", "week"],
      invalid: ["state"],
      signed_out: ["state"],
      not_customer: ["state"],
      unavailable: ["state"],
    },
    hide: { saved: ["hidden", "state"], rejected: ["state"], signed_out: ["state"], not_customer: ["state"], unavailable: ["state"] },
  };
  const VIEWER: Record<string, string[]> = { guest: ["kind"], customer: ["hidden", "kind", "shownAs"], not_customer: ["kind"] };
  const keys = (o: object) => Object.keys(o).sort();

  function names(reply: Record<string, unknown>): string[] {
    const out: string[] = [];
    if (typeof reply.shownAs === "string") out.push(reply.shownAs);
    const week = reply.week as { above: { name: string } | null } | null | undefined;
    if (week?.above) out.push(week.above.name);
    for (const r of (reply.rows as { name: string }[] | undefined) ?? []) out.push(r.name);
    const viewer = reply.viewer as { shownAs?: string | null } | undefined;
    if (typeof viewer?.shownAs === "string") out.push(viewer.shownAs);
    return out;
  }

  function strings(v: unknown): string[] {
    if (typeof v === "string") return [v];
    if (Array.isArray(v)) return v.flatMap(strings);
    if (v && typeof v === "object") return Object.values(v).flatMap(strings);
    return [];
  }

  function check(kind: string, reply: Record<string, unknown>, seen: Set<string>) {
    const state = String(reply.state);
    seen.add(`${kind}:${state}`);
    expect(KEYS[kind][state], `${kind} ${state}`).toBeDefined();
    expect(keys(reply), `${kind} ${state}`).toEqual([...KEYS[kind][state]].sort());
    if (reply.result) expect(keys(reply.result as object)).toEqual(RESULT_KEYS);
    if (reply.best && typeof reply.best === "object") expect(keys(reply.best as object)).toEqual(["before", "isNew"]);
    if (reply.week) {
      const week = reply.week as { above: object | null };
      expect(keys(week)).toEqual(["above", "best", "rank"]);
      if (week.above) expect(keys(week.above)).toEqual(["name", "score"]);
    }
    if (reply.wouldRank && typeof reply.wouldRank === "object") expect(keys(reply.wouldRank as object)).toEqual(["all", "week"]);
    for (const row of (reply.rows as object[] | undefined) ?? []) expect(keys(row)).toEqual(["name", "rank", "score", "you"]);
    if (reply.viewer) {
      const viewer = reply.viewer as { kind: string };
      expect(keys(viewer)).toEqual(VIEWER[viewer.kind]);
      seen.add(`viewer:${viewer.kind}`);
    }
    for (const s of strings(reply)) {
      expect(s, `${kind} ${state}`).not.toMatch(EMAIL);
      expect(s, `${kind} ${state}`).not.toMatch(UUID);
    }
    for (const n of names(reply)) expect(n).toMatch(SHOWN);
    const text = JSON.stringify(reply);
    for (const c of h.customers) {
      if (c.last_name && [...c.last_name].length > 1) expect(text).not.toContain(c.last_name);
      expect(text).not.toContain(c.email);
      expect(text).not.toContain(c.id);
    }
  }

  it("asserts each reply's exact keys, and no email, id or full last name, over every state", async () => {
    const seen = new Set<string>();
    const log = async (kind: string, p: Promise<object>) => {
      const reply = (await p) as Record<string, unknown>;
      check(kind, reply, seen);
      return reply;
    };
    const boards = async () => {
      await log("board", readStarCatchBoard({ range: "week" }));
      await log("board", readStarCatchBoard({ range: "all" }));
    };
    const play = async (until = 59000) => {
      const r = await startedRound();
      h.now += 61000;
      await log("finish", finishStarCatch({ runId: r.runId, taps: aimed(r.seed, "wide", { until }) }));
      return r;
    };

    await boards();
    const g1 = await play(20000);
    await play(8000);
    await boards();
    const key = h.jar.get("mp_sc_guest")!;
    await log("claim", claimStarCatchRuns({ lang: "en-US" }));
    await log("name", saveStarCatchName({ first: "Ivan", last: "Yeo" }));
    await log("hide", setStarCatchHidden({ hidden: true }));

    for (const c of [MEI, IVAN, LONG, EMAILISH]) {
      h.jar.clear();
      signIn(c);
      await play();
      await boards();
    }
    signIn(IVAN);
    h.jar.set("mp_sc_guest", key);
    await log("claim", claimStarCatchRuns({ lang: "en-US" }));
    await log("claim", claimStarCatchRuns({ lang: "en-US" }));
    await boards();

    signIn(NAMELESS);
    await play();
    await log("name", saveStarCatchName({ first: "Nadia", last: "Rahman-Abdullah" }));
    await log("name", saveStarCatchName({ first: "x@y.z", last: "" }));
    await boards();
    await log("hide", setStarCatchHidden({ hidden: true }));
    await boards();
    await log("hide", setStarCatchHidden({ hidden: false }));
    await log("hide", setStarCatchHidden({ hidden: "yes" } as never));
    signIn(EMAILISH);
    await log("name", saveStarCatchName({ first: "Eve", last: "Ong" }));
    await boards();

    signIn(IVAN, true);
    await play();
    await boards();
    await log("name", saveStarCatchName({ first: "Ivan", last: "" }));
    await log("hide", setStarCatchHidden({ hidden: true }));
    signIn(null, false, "approved");
    await log("hide", setStarCatchHidden({ hidden: true }));
    await boards();
    signOut();

    await log("finish", finishStarCatch({ runId: g1.runId, taps: [1, 2] }));
    const late = await startedRound();
    h.now += 200000;
    await log("finish", finishStarCatch({ runId: late.runId, taps: [] }));
    const stale = await startedRound();
    h.db.runs.get(stale.runId)!.sim_version = 0;
    await log("finish", finishStarCatch({ runId: stale.runId, taps: [] }));
    await log("board", readStarCatchBoard({ range: "ever" } as never));
    h.broken.add("star_catch_board");
    h.broken.add("star_catch_finish");
    h.broken.add("star_catch_claim");
    h.broken.add("star_catch_set_name");
    h.broken.add("star_catch_set_hidden");
    await log("board", readStarCatchBoard({ range: "week" }));
    const broken = await startedRound();
    await log("finish", finishStarCatch({ runId: broken.runId, taps: [] }));
    signIn(MEI);
    h.jar.set("mp_sc_guest", "C".repeat(43));
    await log("claim", claimStarCatchRuns({ lang: "en-US" }));
    await log("name", saveStarCatchName({ first: "Mei", last: "" }));
    await log("hide", setStarCatchHidden({ hidden: true }));

    const want = Object.entries(KEYS).flatMap(([kind, states]) => Object.keys(states).map((s) => `${kind}:${s}`));
    expect([...seen].filter((s) => !s.startsWith("viewer:")).sort()).toEqual(want.sort());
    expect([...seen].filter((s) => s.startsWith("viewer:")).sort()).toEqual(["viewer:customer", "viewer:guest", "viewer:not_customer"]);
  });
});

describe("who counts as a Customer: Staff and approved partners leave the board, applicants stay", () => {
  type Case = [string, { admin?: boolean; partner?: PartnerStatus; days?: number }, boolean];
  const CASES: Case[] = [
    ["a plain Customer", {}, true],
    ["a Customer who became active Staff", { admin: true }, false],
    ["a Customer whose Staff row is inactive", { admin: false }, true],
    ["a Customer who became an approved partner", { partner: "approved" }, false],
    ["an approved partner whose sign-in is 8 days old", { partner: "approved", days: 8 }, false],
    ["a pending partner applicant", { partner: "pending" }, true],
    ["a rejected partner applicant", { partner: "rejected" }, true],
    ["a pending applicant whose sign-in is 8 days old", { partner: "pending", days: 8 }, true],
  ];

  it.each(CASES)("%s: every board, place, rival line and the viewer line agree", async (_label, become, listed) => {
    signIn(MEI);
    const m = await startedRound();
    h.now += 61000;
    await finishStarCatch({ runId: m.runId, taps: aimed(m.seed, "wide") });
    signIn(IVAN);
    const i = await startedRound();
    const ivanTaps = aimed(i.seed, "wide", { until: 15000 });
    h.now += 61000;
    await finishStarCatch({ runId: i.runId, taps: ivanTaps });
    signOut();
    const g = await startedRound();
    h.now += 61000;
    await finishStarCatch({ runId: g.runId, taps: aimed(g.seed, "wide", { until: 8000 }) });
    const guestKey = h.jar.get("mp_sc_guest")!;

    const meiAuth = `auth-${MEI.id}`;
    if (become.admin !== undefined) h.adminUsers.push({ auth_user_id: meiAuth, is_active: become.admin });
    signIn(MEI, false, become.partner ?? null, become.days ?? 0);
    const mine = await readStarCatchBoard({ range: "week" });
    expect(mine.state === "ok" && mine.viewer).toEqual(
      listed ? { kind: "customer", shownAs: "Mei T.", hidden: false } : { kind: "not_customer" },
    );

    signOut();
    h.jar.set("mp_sc_guest", guestKey);
    for (const range of ["week", "all"] as const) {
      const b = await readStarCatchBoard({ range });
      if (b.state !== "ok") throw new Error(b.state);
      expect(b.rows.map((r) => r.name)).toEqual(listed ? ["Mei T.", "Ivan Y."] : ["Ivan Y."]);
      expect(b.players).toBe(listed ? 2 : 1);
      expect(b.wouldRank).toBe(listed ? 3 : 2);
    }
    h.jar.clear();
    signIn(IVAN);
    const again = await finishStarCatch({ runId: i.runId, taps: ivanTaps });
    expect(again.state === "done" && again.week).toEqual({
      rank: listed ? 2 : 1,
      best: runOf(i.runId).score,
      above: listed ? { name: "Mei T.", score: runOf(m.runId).score } : null,
    });
  });

  it("hide always acts on the caller's own Customer row, whatever their class: applicant, approved partner, Staff", async () => {
    signIn(MEI);
    const m = await startedRound();
    h.now += 61000;
    await finishStarCatch({ runId: m.runId, taps: aimed(m.seed, "wide") });
    signIn(MEI, false, "pending");
    expect(await setStarCatchHidden({ hidden: true })).toEqual({ state: "saved", hidden: true });
    signIn(MEI, false, "rejected");
    expect(await setStarCatchHidden({ hidden: false })).toEqual({ state: "saved", hidden: false });
    signIn(MEI, false, "approved");
    expect(await setStarCatchHidden({ hidden: true })).toEqual({ state: "saved", hidden: true });
    signIn(MEI, false, "approved", 8);
    expect(await setStarCatchHidden({ hidden: false })).toEqual({ state: "saved", hidden: false });
    signIn(MEI, true);
    expect(await setStarCatchHidden({ hidden: true })).toEqual({ state: "saved", hidden: true });
    const calls = (h.db.calls as Call[]).filter((c) => c.name === "star_catch_set_hidden");
    expect(calls.map((c) => c.args.p_customer_id)).toEqual([MEI.id, MEI.id, MEI.id, MEI.id, MEI.id]);
    expect([...h.db.hidden]).toEqual([MEI.id]);
  });

  it("a partner row found by email is linked and read with its status, as the sign-in does", async () => {
    signIn(MEI);
    h.partnerUsers.push({ id: "p-mail", auth_user_id: null, email: MEI.email, application_status: "approved", partner_id: null });
    expect(await saveStarCatchName({ first: "Mei", last: "" })).toEqual({ state: "not_customer" });
    expect(h.partnerUsers[0].auth_user_id).toBe(`auth-${MEI.id}`);
    h.partnerUsers[0].application_status = "pending";
    expect((await saveStarCatchName({ first: "Mei", last: "" })).state).toBe("saved");
  });
});

describe("publicName: every name that leaves the server", () => {
  const JUNK: [string, string, string][] = [
    ["a Braille blank", "\u2800", FALLBACK_NAME],
    ["a stack of enclosing marks", `Z${"\u0489".repeat(15)}`, "Z"],
    ["stacked non-spacing marks", `Z${"\u0300".repeat(8)}`, "Z\u0300\u0300\u0300"],
    ["digits", "12345", FALLBACK_NAME],
    ["symbols", "\u2605\u2605 $$", FALLBACK_NAME],
    ["a name with digits", "Kai99", "Kai"],
    ["a contact name with a dot and a comma", "Tan, A.B. & Co", "Tan AB Co"],
    ["a Hangul filler", "\u3164", FALLBACK_NAME],
  ];

  it.each(JUNK)("%s is shown cleaned or as Star catcher", (_label, stored, shown) => {
    expect(publicName(stored)).toBe(shown);
    expect(displayProblem(publicName(stored))).toBeNull();
  });

  it("a clean name passes byte for byte, with its initial", () => {
    for (const n of ["Mei T.", "Ivan", "伟明 陈.", "ශ්\u200Dරී P.", "علی\u200Cرضا", "రామ్\u200C K.", "Mary-Jane O.", "D'Arcy", "ကျော်"]) {
      expect(publicName(n)).toBe(n);
    }
    expect(publicName("Ivan 3.")).toBe("Ivan");
    expect(publicName("\u2800 Y.")).toBe(`${FALLBACK_NAME} Y.`);
  });

  it("for any string, the shown name keeps the class, the caps and a letter", () => {
    const anyText = fc.oneof(
      fc.string({ unit: "binary", maxLength: 24 }),
      fc.array(fc.constantFrom(...ALPHABET), { maxLength: 24 }).map((a) => a.join("")),
    );
    fc.assert(
      fc.property(anyText, fc.option(fc.constantFrom("Y.", "3.", "\u0300.", "\u2800."), { nil: null }), (first, initial) => {
        const shown = publicName(initial ? `${first} ${initial}` : first);
        expect(shapeProblem(shown.replace(/ (.)\.$/u, "")), JSON.stringify(shown)).toBeNull();
      }),
      { numRuns: 2000 },
    );
  });

  it.each(JUNK)("%s stored on an account: board rows, the rival line, finish, claim, name and the viewer line all show it cleaned", async (_l, junk, shown) => {
    const JUNKY: Customer = { id: "aaaaaaaa-0000-4000-8000-000000000030", email: "j@x.test", first_name: junk, last_name: "Ong" };
    const want = junk === "\u3164" ? null : `${shown} O.`;
    signIn(JUNKY);
    const j = await startedRound();
    h.now += 61000;
    expect(await finishStarCatch({ runId: j.runId, taps: aimed(j.seed, "wide") })).toMatchObject({ state: "done", shownAs: want });
    expect(await readStarCatchBoard({ range: "week" })).toMatchObject({ viewer: { kind: "customer", shownAs: want } });

    signIn(IVAN);
    const i = await startedRound();
    h.now += 61000;
    const mine = await finishStarCatch({ runId: i.runId, taps: aimed(i.seed, "wide", { until: 3000 }) });
    const board = await readStarCatchBoard({ range: "all" });
    const names = board.state === "ok" ? board.rows.map((row) => row.name) : [];
    for (const n of names) expect(displayProblem(n), n).toBeNull();
    expect(names.includes(want ?? "")).toBe(want !== null);
    expect(mine.state === "done" && (mine.week?.above?.name ?? null)).toBe(want);

    signOut();
    const g = await startedRound();
    h.now += 61000;
    await finishStarCatch({ runId: g.runId, taps: aimed(g.seed, "wide", { until: 2000 }) });
    signIn(JUNKY);
    expect(await claimStarCatchRuns({ lang: "en-US" })).toMatchObject({ state: "claimed", shownAs: want });
    expect(await saveStarCatchName({ first: "Other", last: "" })).toMatchObject({ state: "saved", shownAs: want ?? "Other O." });
  });

  it("for any stored first and last name, every name in board, finish and viewer replies keeps the class", async () => {
    const OTHER: Customer = { id: "aaaaaaaa-0000-4000-8000-000000000031", email: "o@x.test", first_name: "x", last_name: "y" };
    signIn(OTHER);
    const o = await startedRound();
    const oTaps = aimed(o.seed, "wide");
    h.now += 61000;
    await finishStarCatch({ runId: o.runId, taps: oTaps });
    signIn(IVAN);
    const i = await startedRound();
    const iTaps = aimed(i.seed, "wide", { until: 4000 });
    h.now += 61000;
    await finishStarCatch({ runId: i.runId, taps: iTaps });
    const anyName = fc.oneof(
      fc.string({ unit: "binary", maxLength: 40 }),
      fc.array(fc.constantFrom(...ALPHABET), { maxLength: 40 }).map((a) => a.join("")),
    );
    await fc.assert(
      fc.asyncProperty(anyName, fc.option(anyName, { nil: null }), async (first, last) => {
        h.hits = new Map();
        Object.assign(stored(OTHER.id), { first_name: first, last_name: last });
        const replies: Record<string, unknown>[] = [];
        signIn(OTHER);
        replies.push(await readStarCatchBoard({ range: "week" }), await finishStarCatch({ runId: o.runId, taps: oTaps }));
        signIn(IVAN);
        replies.push(await readStarCatchBoard({ range: "all" }), await finishStarCatch({ runId: i.runId, taps: iTaps }));
        for (const reply of replies) {
          const names: string[] = [];
          if (typeof reply.shownAs === "string") names.push(reply.shownAs);
          const week = reply.week as { above: { name: string } | null } | null | undefined;
          if (week?.above) names.push(week.above.name);
          for (const row of (reply.rows as { name: string }[] | undefined) ?? []) names.push(row.name);
          const v = reply.viewer as { shownAs?: string | null } | undefined;
          if (typeof v?.shownAs === "string") names.push(v.shownAs);
          for (const n of names) expect(displayProblem(n), JSON.stringify([first, last, n])).toBeNull();
        }
      }),
      { numRuns: 150 },
    );
  });
});

describe("a partner by verified backup email", () => {
  it("is not a Customer in every action and leaves the board, as the database says; hide still works on their row", async () => {
    const C2: Customer = { id: "aaaaaaaa-0000-4000-8000-000000000040", email: "b@y.test", first_name: "Bea", last_name: "Yap" };
    signIn(C2);
    const r = await startedRound();
    h.now += 61000;
    await finishStarCatch({ runId: r.runId, taps: aimed(r.seed, "wide") });
    signOut();
    expect((await readStarCatchBoard({ range: "all" })).state === "ok").toBe(true);
    expect(await readStarCatchBoard({ range: "all" })).toMatchObject({ rows: [{ name: "Bea Y." }] });

    h.partnerUsers.push({
      id: "p-backup", auth_user_id: null, email: "p@x.test", application_status: "approved", partner_id: null,
      backup_email: "B@Y.test", backup_email_verified: true,
    });
    expect(await readStarCatchBoard({ range: "all" })).toMatchObject({ rows: [], players: 0 });
    signIn(C2);
    expect(h.partnerUsers.find((p) => p.id === "p-backup")).toBeDefined();
    expect(await readStarCatchBoard({ range: "week" })).toMatchObject({ viewer: { kind: "not_customer" }, rows: [] });
    expect(await saveStarCatchName({ first: "Bea", last: "" })).toEqual({ state: "not_customer" });
    const again = await startedRound();
    expect(runOf(again.runId).customer_id).toBeNull();
    expect(await setStarCatchHidden({ hidden: true })).toEqual({ state: "saved", hidden: true });

    h.partnerUsers[h.partnerUsers.length - 1].backup_email_verified = false;
    expect(await saveStarCatchName({ first: "Bea", last: "" })).toMatchObject({ state: "saved" });
    expect(await setStarCatchHidden({ hidden: false })).toEqual({ state: "saved", hidden: false });
    signOut();
    expect(await readStarCatchBoard({ range: "all" })).toMatchObject({ rows: [{ name: "Bea Y." }] });
  });
});
