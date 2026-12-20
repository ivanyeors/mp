import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createStarCatchDb } from "@/.claude/skills/preview/fixtures/star-catch.mjs";
import { FIELDS, type FieldId } from "@/lib/star-catch/field";
import { starX, starY } from "@/lib/star-catch/path";
import { createRound, replay, tap } from "@/lib/star-catch/round";
import { RULES } from "@/lib/star-catch/rules";

type Customer = { id: string; email: string; first_name: string | null; last_name: string | null };
type Call = { name: string; args: Record<string, unknown> };

const h = vi.hoisted(() => ({
  db: null as unknown as ReturnType<typeof createStarCatchDb>,
  now: 0,
  seed: 0,
  enabled: true,
  customers: [] as Customer[],
  jar: new Map<string, string>(),
  cookieSets: [] as { name: string; value: string; options: Record<string, unknown> }[],
  user: null as { id: string; email: string; email_confirmed_at: string } | null,
  staff: false,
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
vi.mock("@/lib/auth/user", () => ({ getAuthUser: async () => h.user, getAuthIdentity: async () => h.user }));
vi.mock("@/lib/auth/admin", () => ({ getAdminContext: async () => (h.staff ? { memberId: "member" } : null) }));
vi.mock("@/lib/shop/customer-addresses", () => ({ getCurrentCustomerId: async () => h.customerId }));
vi.mock("@/lib/auth/customer-identity", () => ({
  linkCustomerToAuthUser: async () => {
    h.customerId = h.linked;
    return { id: h.linked };
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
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
const { startStarCatch, finishStarCatch, claimStarCatchRuns, readStarCatchBoard } = actions;

const ACTIONS_FILE = join(process.cwd(), "app/[lang]/explore/star-catch-actions.ts");
const OTHER_GUEST = "B".repeat(43);
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const finishes = () => (h.db.calls as Call[]).filter((c) => c.name === "star_catch_finish");
const runOf = (id: string) => h.db.runs.get(id) as Record<string, unknown>;

function signIn(customer: Customer | null, staff = false) {
  h.user = { id: "auth-1", email: "player@x.test", email_confirmed_at: "2026-01-01T00:00:00Z" };
  h.staff = staff;
  h.customerId = customer?.id ?? null;
  if (customer && !h.customers.some((c) => c.id === customer.id)) h.customers.push(customer);
}

function signOut() {
  h.user = null;
  h.staff = false;
  h.customerId = null;
}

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
  const r = await startStarCatch({ field, sim: 1, lang: "en-US" });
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
  signOut();
  h.db = createStarCatchDb({ now: () => h.now, drawSeed: () => h.seed, customers: () => h.customers, enabled: () => h.enabled });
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
    ["an unknown field", { field: "square", sim: 1, lang: "en-US" }],
    ["a field that is not a string", { field: ["wide"], sim: 1, lang: "en-US" }],
    ["a fractional sim", { field: "wide", sim: 1.5, lang: "en-US" }],
    ["a sim as text", { field: "wide", sim: "1", lang: "en-US" }],
  ])("refuses %s", async (_label, input) => {
    expect(await startStarCatch(input as never)).toEqual({ state: "rejected" });
    expect(h.db.runs.size).toBe(0);
  });

  it("another sim version is stale", async () => {
    expect(await startStarCatch({ field: "wide", sim: 2, lang: "en-US" })).toEqual({ state: "stale" });
    expect(h.db.runs.size).toBe(0);
  });

  it("switched off, busy after three open rounds, busy past the start limits", async () => {
    h.enabled = false;
    expect(await startStarCatch({ field: "wide", sim: 1, lang: "en-US" })).toEqual({ state: "off" });
    h.enabled = true;
    signIn(IVAN);
    for (let i = 0; i < 3; i += 1) await startedRound();
    expect(await startStarCatch({ field: "wide", sim: 1, lang: "en-US" })).toEqual({ state: "busy" });
    signIn(MEI);
    h.hits.set(`star-catch-start-ip|${h.ip}`, 40);
    expect(await startStarCatch({ field: "wide", sim: 1, lang: "en-US" })).toEqual({ state: "busy" });
    h.hits.clear();
    h.hits.set(`star-catch-start-owner|${MEI.id}`, 12);
    expect(await startStarCatch({ field: "wide", sim: 1, lang: "en-US" })).toEqual({ state: "busy" });
  });

  it("a cookie-less start mints a key only within 10 new keys per IP in 10 minutes", async () => {
    for (let i = 0; i < 10; i += 1) {
      h.jar.clear();
      await startedRound();
    }
    h.jar.clear();
    expect(await startStarCatch({ field: "wide", sim: 1, lang: "en-US" })).toEqual({ state: "busy" });
    expect(h.cookieSets).toHaveLength(10);
    expect(h.db.runs.size).toBe(10);
    expect(h.rateCalls.some((c) => c.bucket.startsWith("star-catch-start-owner"))).toBe(false);
  });

  it("over the IP limit nothing else is counted, minted or written", async () => {
    h.hits.set(`star-catch-start-ip|${h.ip}`, 40);
    expect(await startStarCatch({ field: "wide", sim: 1, lang: "en-US" })).toEqual({ state: "busy" });
    expect(h.rateCalls).toEqual([{ bucket: "star-catch-start-ip", key: h.ip }]);
    expect(h.cookieSets).toHaveLength(0);
    expect(h.db.calls).toEqual([]);
  });

  it("a guest who keeps the cookie is held to three open rounds, 12 starts in 10 minutes and 200 a day", async () => {
    await startedRound();
    const owner = `g:${sha(h.jar.get("mp_sc_guest")!)}`;
    await startedRound();
    await startedRound();
    expect(await startStarCatch({ field: "wide", sim: 1, lang: "en-US" })).toEqual({ state: "busy" });
    expect(h.cookieSets).toHaveLength(1);
    h.now += 129000;
    expect((await startStarCatch({ field: "wide", sim: 1, lang: "en-US" })).state).toBe("started");
    expect(h.hits.get(`star-catch-start-owner|${owner}`)).toBe(4);
    h.hits.set(`star-catch-start-owner|${owner}`, 12);
    expect(await startStarCatch({ field: "wide", sim: 1, lang: "en-US" })).toEqual({ state: "busy" });
    h.hits.delete(`star-catch-start-owner|${owner}`);
    h.hits.set(`star-catch-start-owner-day|${owner}`, 200);
    expect(await startStarCatch({ field: "wide", sim: 1, lang: "en-US" })).toEqual({ state: "busy" });
    expect(h.rateCalls.filter((c) => c.bucket === "star-catch-start-new-ip")).toHaveLength(1);
  });

  it("a missing database function is unavailable, never a throw", async () => {
    h.broken.add("star_catch_start");
    expect(await startStarCatch({ field: "wide", sim: 1, lang: "en-US" })).toEqual({ state: "unavailable" });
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
    runOf(r.runId).sim_version = 2;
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
    expect(Object.keys(done).sort()).toEqual(["best", "guest", "needsName", "onBoard", "result", "shownAs", "state", "week", "wouldRank"]);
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
