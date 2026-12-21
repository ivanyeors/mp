import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createStarCatchDb } from "@/.claude/skills/preview/fixtures/star-catch.mjs";
import type { FieldId } from "@/lib/star-catch/field";
import { FLAG_DEAD_CENTRE, FLAG_INSTANT } from "@/lib/star-catch/plausible";
import { replay } from "@/lib/star-catch/round";
import { RULES } from "@/lib/star-catch/rules";
import { BOARD_VERSIONS, SIM_VERSION } from "@/lib/star-catch/version";
import { admissible, aimedTaps } from "./bots";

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
type Call = { name: string; args: Record<string, unknown> };
type Run = Record<string, unknown>;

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
  customerId: null as string | null,
  linked: "cccccccc-0000-4000-8000-000000000001",
  ip: "203.0.113.9",
  hits: new Map<string, number>(),
  logs: [] as string[],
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
  getAuthUser: async () => h.user,
  getAuthIdentity: async () => h.user,
}));
vi.mock("@/lib/auth/admin", () => ({
  getAdminContext: async () => {
    const user = h.user;
    const staff = h.staff || (user !== null && h.adminUsers.some((a) => a.auth_user_id === user.id && a.is_active));
    return staff ? { memberId: "member" } : null;
  },
}));
vi.mock("@/lib/shop/customer-addresses", () => ({
  getCurrentCustomerId: async () => h.customerId,
}));
vi.mock("@/lib/auth/customer-identity", async (original) => ({
  ...(await original<typeof import("@/lib/auth/customer-identity")>()),
  linkCustomerToAuthUser: async () => {
    h.customerId = h.linked;
    return { id: h.linked };
  },
}));

function partnerTable() {
  const filters: ((row: PartnerRow) => boolean)[] = [];
  const unlike = (p: string) => p.replace(/\\([\\%_])/g, "$1").toLowerCase();
  const q = {
    select: () => q,
    update: () => q,
    eq: (col: string, v: unknown) => {
      filters.push((r) => (r as Record<string, unknown>)[col] === v);
      return q;
    },
    is: () => q,
    ilike: (col: string, pattern: string) => {
      filters.push((r) => String((r as Record<string, unknown>)[col] ?? "").toLowerCase() === unlike(pattern));
      return q;
    },
    maybeSingle: async () => ({ data: h.partnerUsers.filter((r) => filters.every((f) => f(r)))[0] ?? null, error: null }),
    then: (resolve: (v: { data: null; error: null }) => void) => resolve({ data: null, error: null }),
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
        const key = `${wire.p_bucket}|${wire.p_key}`;
        const n = (h.hits.get(key) ?? 0) + 1;
        h.hits.set(key, n);
        return { data: n > Number(wire.p_max), error: null };
      }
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

const actions = await import("@/app/[lang]/explore/star-catch-actions");

const replies: { action: string; reply: unknown }[] = [];
function traced<A extends unknown[], R>(action: string, fn: (...a: A) => Promise<R>) {
  return async (...a: A): Promise<R> => {
    const reply = await fn(...a);
    replies.push({ action, reply });
    return reply;
  };
}
const startStarCatch = traced("start", actions.startStarCatch);
const finishStarCatch = traced("finish", actions.finishStarCatch);
const claimStarCatchRuns = traced("claim", actions.claimStarCatchRuns);
const readStarCatchBoard = traced("board", actions.readStarCatchBoard);
const saveStarCatchName = traced("name", actions.saveStarCatchName);
const setStarCatchHidden = traced("hide", actions.setStarCatchHidden);

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const runOf = (id: string) => h.db.runs.get(id) as Run;
const calls = () => h.db.calls as Call[];
const DAY_MS = 24 * 60 * 60 * 1000;
const START = { field: "wide" as FieldId, sim: SIM_VERSION, lang: "en-US" };

function customer(n: number, first: string | null, last: string | null): Customer {
  return { id: `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, "0")}`, email: `c${n}@attack.test`, first_name: first, last_name: last };
}
const IVAN = customer(1, "Ivan", "Yeo");
const MEI = customer(2, "Mei", "Tan");
const BEA = customer(3, "Bea", "Yap");

function signIn(c: Customer, opts: { staff?: boolean; partner?: boolean } = {}) {
  const id = `auth-${c.id}`;
  h.user = { id, email: c.email, email_confirmed_at: "2026-01-01T00:00:00Z", last_sign_in_at: new Date(h.now).toISOString() };
  h.staff = opts.staff === true;
  h.partnerUsers = h.partnerUsers.filter((p) => p.auth_user_id !== id);
  if (opts.partner) h.partnerUsers.push({ id: `p-${id}`, auth_user_id: id, email: c.email, application_status: "approved", partner_id: null });
  h.customerId = c.id;
  if (!h.customers.some((x) => x.id === c.id)) h.customers.push({ ...c, auth_user_id: id });
}

function signOut() {
  h.user = null;
  h.staff = false;
  h.customerId = null;
}

function guest(key: string) {
  signOut();
  h.jar.set("mp_sc_guest", key);
}

function stored(): string {
  const board = (week: boolean) => h.db.rpc.star_catch_bests({ p_week: week, p_sim_versions: BOARD_VERSIONS });
  return JSON.stringify({
    runs: [...h.db.runs.values()],
    hidden: [...h.db.hidden],
    customers: h.customers,
    week: board(true),
    all: board(false),
  });
}

async function started(field: FieldId = "wide") {
  const r = await startStarCatch({ ...START, field });
  if (r.state !== "started") throw new Error(`not started: ${r.state}`);
  return r;
}

async function played(field: FieldId = "wide", taps?: (seed: number) => number[]) {
  const r = await started(field);
  h.now += 61000;
  const sent = taps ? taps(r.seed) : aimedTaps(r.seed, field);
  const done = await finishStarCatch({ runId: r.runId, taps: sent });
  if (done.state !== "done") throw new Error(`not done: ${done.state}`);
  return { ...r, sent, done };
}

async function boardNames(range: "week" | "all" = "all"): Promise<string[]> {
  const was = { user: h.user, staff: h.staff, customerId: h.customerId, jar: new Map(h.jar) };
  signOut();
  h.jar.clear();
  const b = await readStarCatchBoard({ range });
  Object.assign(h, { user: was.user, staff: was.staff, customerId: was.customerId, jar: was.jar });
  if (b.state !== "ok") throw new Error(`board: ${b.state}`);
  return b.rows.map((r) => `${r.name}:${r.score}`);
}

function seedPlayers(n: number) {
  for (let i = 0; i < n; i += 1) {
    const c = customer(100 + i, `Player${String.fromCharCode(65 + (i % 26))}`, "Many");
    h.customers.push({ ...c, auth_user_id: null });
    const id = `bbbbbbbb-0000-4000-8000-${String(i).padStart(12, "0")}`;
    h.db.runs.set(id, {
      id, customer_id: c.id, guest_key_hash: null, status: "finished", sim_version: SIM_VERSION, field: "wide", seed: i,
      started_at: h.now - 70000, deadline_at: h.now + 58000, finished_at: h.now - 5000, taps: [], taps_sha256: sha("[]"),
      score: 5000 - i, stats: { score: 5000 - i }, eligible: true, flags: 0, claimed_at: null,
    });
  }
}

beforeEach(() => {
  h.now = Date.parse("2026-12-21T04:00:00Z");
  h.seed = 20261221;
  h.enabled = true;
  h.customers = [];
  h.jar = new Map();
  h.cookieSets = [];
  h.hits = new Map();
  h.adminUsers = [];
  h.partnerUsers = [];
  h.logs = [];
  replies.length = 0;
  for (const c of [IVAN, MEI, BEA]) h.customers.push({ ...c, auth_user_id: `auth-${c.id}` });
  signOut();
  h.db = createStarCatchDb({
    now: () => h.now,
    drawSeed: () => h.seed,
    customers: () => h.customers,
    enabled: () => h.enabled,
    adminUsers: () => h.adminUsers,
    partnerUsers: () => h.partnerUsers,
  });
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => void h.logs.push(args.map(String).join(" ")));
});

afterEach(() => {
  const secrets = [
    ...h.customers.flatMap((c) => [c.id, c.email, c.auth_user_id ?? ""]),
    ...h.cookieSets.flatMap((c) => [c.value, sha(c.value)]),
    ...[...h.jar.values()].flatMap((v) => [v, sha(v)]),
    ...[...h.db.runs.values()].map((r) => String(r.guest_key_hash ?? "")),
  ].filter((s) => s.length > 0);
  for (const { action, reply } of replies) {
    const text = JSON.stringify(reply);
    for (const s of secrets) expect(text, `${action} reply carries ${s}`).not.toContain(s);
    const started = action === "start" && (reply as { state: string }).state === "started";
    if (!started) expect(text, `${action} reply carries a seed`).not.toMatch(/"seed"/);
  }
  for (const line of h.logs) for (const s of secrets) expect(line, "a log line carries an id, an email or a key").not.toContain(s);
  vi.restoreAllMocks();
});

describe("threat table, Stopped: each attack gets the reply it should and changes nothing stored", () => {
  it("Post a made-up score: a finish carrying score, result, stats, eligible and customerId is scored by the replay alone", async () => {
    signIn(IVAN);
    const r = await started();
    const taps = aimedTaps(r.seed, "wide", { until: 20000 });
    h.now += 61000;
    const forged = {
      runId: r.runId,
      taps,
      score: 999999,
      result: { score: 999999, catchScore: 999999 },
      stats: { score: 999999 },
      eligible: true,
      customerId: MEI.id,
      flags: 0,
    };
    const done = await finishStarCatch(forged as never);
    const honest = replay(RULES, r.seed, "wide", taps)!.result;
    expect(done).toMatchObject({ state: "done", result: honest });
    expect(runOf(r.runId)).toMatchObject({ score: honest.score, stats: honest, customer_id: IVAN.id });
    expect(JSON.stringify(calls())).not.toContain("999999");
    expect(JSON.stringify(calls())).not.toContain(MEI.id);
  });

  it("Replay a good run's taps: a perfect tap list for another run's seed scores only what that seed's replay gives", async () => {
    signIn(IVAN);
    h.seed = 111;
    const a = await started();
    h.seed = 222;
    const b = await started();
    const perfectForA = aimedTaps(a.seed, "wide", { rainbows: true });
    const onA = replay(RULES, a.seed, "wide", perfectForA)!.result.score;
    h.now += 61000;
    const before = stored();
    expect(replay(RULES, b.seed, "wide", perfectForA)).toBeNull();
    expect(await finishStarCatch({ runId: b.runId, taps: perfectForA })).toEqual({ state: "rejected" });
    expect(stored()).toBe(before);
    const fitted = admissible(b.seed, "wide", perfectForA);
    const onB = replay(RULES, b.seed, "wide", fitted)!.result.score;
    const done = await finishStarCatch({ runId: b.runId, taps: fitted });
    expect(done.state === "done" && done.result.score).toBe(onB);
    expect(runOf(b.runId).score).toBe(onB);
    expect(onB).toBeLessThan(onA / 4);
    expect(runOf(a.runId).status).toBe("open");
  });

  it("Finish the same run twice: other taps are rejected and change nothing; the same taps get the stored result back", async () => {
    signIn(IVAN);
    const { runId, sent, done } = await played();
    const before = stored();
    const better = aimedTaps(h.seed, "wide", { rainbows: true });
    expect(await finishStarCatch({ runId, taps: better })).toEqual({ state: "rejected" });
    expect(await finishStarCatch({ runId, taps: [] })).toEqual({ state: "rejected" });
    expect(stored()).toBe(before);
    const again = await finishStarCatch({ runId, taps: sent });
    expect(again.state === "done" && again.result).toEqual(done.state === "done" && done.result);
    expect(stored()).toBe(before);
  });

  it("Finish the same run twice at once: one finish counts, the other is rejected", async () => {
    signIn(IVAN);
    const r = await started();
    h.now += 61000;
    const one = aimedTaps(r.seed, "wide");
    const two = aimedTaps(r.seed, "wide", { rainbows: true });
    const [a, b] = await Promise.all([finishStarCatch({ runId: r.runId, taps: one }), finishStarCatch({ runId: r.runId, taps: two })]);
    expect([a.state, b.state].sort()).toEqual(["done", "rejected"]);
    const kept = a.state === "done" ? one : two;
    expect(runOf(r.runId).score).toBe(replay(RULES, r.seed, "wide", kept)!.result.score);
    expect(calls().filter((c) => c.name === "star_catch_finish")).toHaveLength(2);
  });

  it("Finish someone else's run: another guest key, another Customer and no owner at all are rejected; the run stays open and theirs", async () => {
    guest("A".repeat(43));
    const r = await started();
    h.now += 61000;
    const taps = aimedTaps(r.seed, "wide");
    const before = stored();
    guest("B".repeat(43));
    expect(await finishStarCatch({ runId: r.runId, taps })).toEqual({ state: "rejected" });
    signIn(MEI);
    h.jar.clear();
    expect(await finishStarCatch({ runId: r.runId, taps })).toEqual({ state: "rejected" });
    signOut();
    h.jar.clear();
    expect(await finishStarCatch({ runId: r.runId, taps })).toEqual({ state: "rejected" });
    expect(stored()).toBe(before);

    signIn(IVAN);
    h.jar.clear();
    const mine = await started();
    h.now += 61000;
    const before2 = stored();
    signIn(MEI);
    expect(await finishStarCatch({ runId: mine.runId, taps: aimedTaps(mine.seed, "wide") })).toEqual({ state: "rejected" });
    guest("A".repeat(43));
    expect(await finishStarCatch({ runId: mine.runId, taps: aimedTaps(mine.seed, "wide") })).toEqual({ state: "rejected" });
    expect(stored()).toBe(before2);
    expect(runOf(mine.runId)).toMatchObject({ status: "open", customer_id: IVAN.id });
  });

  it("Bigger hit radius or slower stars in the client: taps just outside the real radius catch nothing", async () => {
    signIn(IVAN);
    const r = await started();
    const radius = RULES.kinds.star.radius.wide;
    const targets: number[] = [];
    const wide = aimedTaps(r.seed, "wide", { dx: 0, dy: 0, normal: radius + 20, targets });
    h.now += 61000;
    const done = await finishStarCatch({ runId: r.runId, taps: wide });
    const expected = replay(RULES, r.seed, "wide", wide);
    if (expected === null) expect(done).toEqual({ state: "rejected" });
    else {
      expect(done.state === "done" && done.result.score).toBe(expected.result.score);
      expect(targets.length).toBeGreaterThan(40);
      expect(expected.events.filter((e) => e.type === "catch" && e.star === targets[e.tap])).toEqual([]);
    }
  });

  it("Supabase client in the browser: no browser module names a star_catch table or function; the actions use the service role", () => {
    const reaches = /\.(from|rpc)\(\s*["'`]star_catch_/;
    const roots = ["app", "components", "hooks"];
    const server = new Set(["app/[lang]/explore/star-catch-actions.ts"]);
    const found: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) {
          if (f !== "__tests__") walk(p);
        } else if (/\.(ts|tsx)$/.test(f) && !f.endsWith(".check.ts") && !server.has(p) && reaches.test(readFileSync(p, "utf8"))) {
          found.push(p);
        }
      }
    };
    for (const r of roots) walk(r);
    expect(found).toEqual([]);
    const source = readFileSync("app/[lang]/explore/star-catch-actions.ts", "utf8");
    expect(source.startsWith('"use server";')).toBe(true);
    expect(source).toMatch(/import \{ supabaseAdmin \} from "@\/lib\/supabase\/server";/);
    expect(source).not.toMatch(/supabase\/client|createBrowserClient|NEXT_PUBLIC_SUPABASE_ANON_KEY/);
  });

  it("Name spoofing: no game action takes a display name; a name stored elsewhere with markup or an email is never shown as such", async () => {
    signIn(IVAN);
    const { runId } = await played("wide", (seed) => aimedTaps(seed, "wide", { until: 30000 }));
    expect(JSON.stringify(calls())).not.toMatch(/Mallory/);
    await finishStarCatch({ runId, taps: [], name: "Mallory" } as never);
    await startStarCatch({ ...START, name: "Mallory", first: "Mallory" } as never);
    expect(JSON.stringify(calls())).not.toMatch(/Mallory/);
    expect(stored()).not.toMatch(/Mallory/);

    const markup = customer(50, '<img src=x onerror="alert(1)">Eve', "<b>Q</b>");
    const email = customer(51, "eve@evil.test", "Smith");
    for (const c of [markup, email]) {
      signIn(c);
      await played("wide", (seed) => aimedTaps(seed, "wide", { until: 30000 }));
    }
    const names = await boardNames();
    expect(names.join("|")).not.toMatch(/[<>"=@]/);
    expect(names.some((n) => n.includes("evil"))).toBe(false);
  });

  it("A later, worse run lowers the best: it never does, and nothing rewrites a finished result", async () => {
    signIn(IVAN);
    const good = await played();
    const goodScore = good.done.state === "done" ? good.done.result.score : -1;
    const frozen = JSON.stringify(runOf(good.runId));
    await played("wide", (seed) => aimedTaps(seed, "wide", { until: 5000 }));
    expect(await boardNames()).toEqual([`Ivan Y.:${goodScore}`]);
    expect(JSON.stringify(runOf(good.runId))).toBe(frozen);
  });

  it("Stale client after a rules change: a start with a forged sim is stale or rejected and writes nothing; an older run's finish is stale", async () => {
    signIn(IVAN);
    for (const sim of [0, 1, SIM_VERSION + 1, 999, -1]) expect(await startStarCatch({ ...START, sim })).toEqual({ state: "stale" });
    for (const sim of [String(SIM_VERSION), 1.5, null, Number.NaN, { valueOf: () => SIM_VERSION }]) {
      expect(await startStarCatch({ ...START, sim } as never)).toEqual({ state: "rejected" });
    }
    expect(h.db.runs.size).toBe(0);
    expect(calls()).toEqual([]);
    const r = await started();
    runOf(r.runId).sim_version = SIM_VERSION - 1;
    h.now += 61000;
    const before = stored();
    expect(await finishStarCatch({ runId: r.runId, taps: aimedTaps(r.seed, "wide") })).toEqual({ state: "stale" });
    expect(stored()).toBe(before);
  });

  it("One guest run claimed by two accounts: the second Customer, holding a copy of the cookie, gets nothing", async () => {
    const key = "K".repeat(43);
    guest(key);
    const { runId } = await played();
    signIn(IVAN);
    h.jar.set("mp_sc_guest", key);
    expect(await claimStarCatchRuns({ lang: "en-US" })).toMatchObject({ state: "claimed", moved: 1 });
    expect(h.jar.has("mp_sc_guest")).toBe(false);
    const before = stored();
    signIn(MEI);
    h.jar.set("mp_sc_guest", key);
    expect(await claimStarCatchRuns({ lang: "en-US" })).toEqual({ state: "nothing" });
    expect(stored()).toBe(before);
    expect(runOf(runId)).toMatchObject({ customer_id: IVAN.id, guest_key_hash: null });
  });
});

describe("threat table, Stopped: the taps themselves", () => {
  async function openRound() {
    signIn(IVAN);
    const r = await started();
    h.now += 61000;
    return r;
  }
  async function refused(runId: string, taps: unknown) {
    const before = stored();
    expect(await finishStarCatch({ runId, taps } as never)).toEqual({ state: "rejected" });
    expect(stored()).toBe(before);
    expect(runOf(runId).status).toBe("open");
  }

  it("taps dated ahead of the server clock are rejected, and the same taps count once the clock has caught up", async () => {
    signIn(IVAN);
    const r = await started();
    const taps = aimedTaps(r.seed, "wide");
    h.now += 30000;
    await refused(r.runId, taps);
    h.now += 31000;
    expect((await finishStarCatch({ runId: r.runId, taps })).state).toBe("done");
  });

  it("taps out of order", async () => {
    const r = await openRound();
    const taps = aimedTaps(r.seed, "wide");
    const swapped = [...taps.slice(3, 6), ...taps.slice(0, 3), ...taps.slice(6)];
    await refused(r.runId, swapped);
  });

  it("taps closer together than the rules allow (19 ms after a catch; the rules' minimum gap is 20 ms)", async () => {
    const r = await openRound();
    expect(RULES.minTapGapMs).toBe(20);
    const first = aimedTaps(r.seed, "wide").slice(0, 3);
    expect(replay(RULES, r.seed, "wide", first)!.events[0].type).toBe("catch");
    const far = (gap: number) => [...first, first[0] + gap, first[1] > 800 ? 10 : 1590, first[2] > 400 ? 10 : 790];
    await refused(r.runId, far(19));
    expect((await finishStarCatch({ runId: r.runId, taps: far(20) })).state).toBe("done");
  });

  it("601 taps", async () => {
    const r = await openRound();
    const taps: number[] = [];
    for (let i = 0; i < 601; i += 1) taps.push(i * 90, 10, 10);
    await refused(r.runId, taps);
  });

  it.each([
    ["x past the right edge", [1000, 1601, 100]],
    ["y past the bottom", [1000, 100, 801]],
    ["a negative x", [1000, -1, 100]],
    ["a negative time", [-1, 100, 100]],
    ["a tap at the end of the round", [60000, 100, 100]],
  ])("taps outside the field or the round: %s", async (_label, taps) => {
    const r = await openRound();
    await refused(r.runId, taps);
  });

  it.each([
    ["non-integers", [1000.5, 100, 100]],
    ["NaN", [Number.NaN, 100, 100]],
    ["Infinity", [Number.POSITIVE_INFINITY, 100, 100]],
    ["strings", ["1000", "100", "100"]],
    ["nested arrays", [[1000], [100], [100]]],
    ["objects", [{ t: 1000 }, 100, 100]],
    ["null", null],
    ["a string", "1000,100,100"],
    ["not in threes", [1000, 100]],
    ["a number past 2^53", [2 ** 53 + 2, 100, 100]],
  ])("taps that are not whole numbers in threes: %s", async (_label, taps) => {
    const r = await openRound();
    await refused(r.runId, taps);
  });

  it("a 2 MB tap array is rejected before any database call", async () => {
    const r = await openRound();
    const huge = new Array(700002).fill(1);
    expect(JSON.stringify(huge).length).toBeGreaterThan(1_400_000);
    const before = calls().length;
    await refused(r.runId, huge);
    expect(calls().slice(before).filter((c) => c.name !== "star_catch_bests")).toEqual([]);
  });

  it("a finish after the deadline is expired and writes nothing", async () => {
    signIn(IVAN);
    const r = await started();
    h.now += 128001;
    const before = stored();
    expect(await finishStarCatch({ runId: r.runId, taps: aimedTaps(r.seed, "wide") })).toEqual({ state: "expired" });
    expect(stored()).toBe(before);
  });

  it("late or re-timed taps gain nothing: shifted by ±40 and ±250 ms, the stored total is the replay of exactly what was sent", async () => {
    signIn(IVAN);
    const honestTaps = aimedTaps(h.seed, "wide");
    const honest = replay(RULES, h.seed, "wide", honestTaps)!.result.score;
    const outcomes: string[] = [];
    const shifted = (by: number) => honestTaps.map((v, i) => (i % 3 === 0 ? v + by : v));
    const lists = [-250, -40, 40, 250].flatMap((by) => [
      { by: `${by}`, taps: shifted(by) },
      { by: `${by}, refused taps dropped`, taps: admissible(h.seed, "wide", shifted(by)) },
    ]);
    for (const { by: shift, taps: sent } of lists) {
      const r = await started();
      h.now += 61000;
      const local = replay(RULES, r.seed, "wide", sent);
      const before = stored();
      const reply = await finishStarCatch({ runId: r.runId, taps: sent });
      if (local === null) {
        expect(reply).toEqual({ state: "rejected" });
        expect(stored()).toBe(before);
        outcomes.push(`${shift}: rejected`);
      } else {
        expect(reply.state === "done" && reply.result).toEqual(local.result);
        expect(runOf(r.runId).score).toBe(local.result.score);
        expect(local.result.score).toBeLessThanOrEqual(honest);
        outcomes.push(`${shift}: ${local.result.score}`);
      }
    }
    expect(outcomes.filter((o) => o.endsWith("rejected")).length).toBeGreaterThan(0);
    expect(outcomes.filter((o) => !o.endsWith("rejected")).length).toBeGreaterThanOrEqual(4);
  });

  it("taps played on the other field (tall taps on a wide round, wide taps on a tall one) score only what this round's replay gives", async () => {
    signIn(IVAN);
    for (const [field, other] of [["wide", "tall"], ["tall", "wide"]] as const) {
      const r = await started(field);
      h.now += 61000;
      const sent = aimedTaps(r.seed, other, { rainbows: true });
      const before = stored();
      expect(replay(RULES, r.seed, field, sent)).toBeNull();
      expect(await finishStarCatch({ runId: r.runId, taps: sent })).toEqual({ state: "rejected" });
      expect(stored()).toBe(before);
      const fitted = admissible(r.seed, field, sent);
      const local = replay(RULES, r.seed, field, fitted)!.result.score;
      const reply = await finishStarCatch({ runId: r.runId, taps: fitted });
      expect(reply.state === "done" && reply.result.score).toBe(local);
      expect(runOf(r.runId)).toMatchObject({ field, score: local });
      expect(local).toBeLessThan(replay(RULES, r.seed, other, sent)!.result.score);
    }
  });
});

describe("threat table, Not stopped: the bound is documented", () => {
  it("Compute a perfect tap list from the seed / a bot in a real browser: a perfect bot's run is accepted, scored and ranked", async () => {
    signIn(IVAN);
    const { runId, sent, done } = await played("wide", (seed) => aimedTaps(seed, "wide", { dx: 10, dy: 0, reaction: 300, rainbows: true }));
    const local = replay(RULES, h.seed, "wide", sent)!.result;
    expect(done).toMatchObject({ state: "done", result: local, onBoard: true });
    expect(runOf(runId)).toMatchObject({ eligible: true, flags: 0, score: local.score });
    expect(await boardNames()).toEqual([`Ivan Y.:${local.score}`]);
  });

  it.each([
    ["dead centre", { dx: 0, dy: 0, reaction: 350 }, FLAG_DEAD_CENTRE],
    ["instant", { dx: 7, dy: 7, reaction: 30 }, FLAG_INSTANT],
  ])("the %s variant is stored and scored with eligible = false, never reaches the board, and no reply says so", async (_label, aim, flag) => {
    signIn(IVAN);
    const { runId, sent, done } = await played("wide", (seed) => aimedTaps(seed, "wide", aim));
    const local = replay(RULES, h.seed, "wide", sent)!.result;
    expect(done).toMatchObject({ state: "done", result: local });
    expect(JSON.stringify(done)).not.toMatch(/flag|eligible|bot|cheat/i);
    expect(runOf(runId)).toMatchObject({ eligible: false, score: local.score });
    expect(Number(runOf(runId).flags) & flag).toBe(flag);
    expect(await boardNames("week")).toEqual([]);
    expect(await boardNames("all")).toEqual([]);
  });
});

describe("Bounded rows and rate limits", () => {
  it("Flood start: the 41st start in 10 minutes from one address is refused and writes nothing (ADR 0071: 40 per IP)", async () => {
    for (let i = 0; i < 40; i += 1) {
      guest(`k${String(i).padStart(42, "0")}`);
      await started();
    }
    const before = stored();
    guest(`k${"9".repeat(42)}`);
    expect(await startStarCatch(START)).toEqual({ state: "busy" });
    expect(h.db.runs.size).toBe(40);
    expect(stored()).toBe(before);
    h.ip = "198.51.100.7";
    expect((await startStarCatch(START)).state).toBe("started");
    h.ip = "203.0.113.9";
  });

  it("Flood start: the 11th start that would mint a new guest key from one address is refused, with no cookie and no row", async () => {
    for (let i = 0; i < 10; i += 1) {
      h.jar.clear();
      await started();
    }
    h.jar.clear();
    expect(await startStarCatch(START)).toEqual({ state: "busy" });
    expect(h.db.runs.size).toBe(10);
    expect(h.cookieSets).toHaveLength(10);
  });

  it("Start until the seed is lucky: one owner's 13th start in 10 minutes is refused; a fourth open round is refused", async () => {
    signIn(IVAN);
    for (let i = 0; i < 3; i += 1) await started();
    expect(await startStarCatch(START)).toEqual({ state: "busy" });
    for (let i = 0; i < 8; i += 1) {
      h.now += 129000;
      await started();
    }
    h.now += 129000;
    expect(h.db.runs.size).toBe(11);
    expect(await startStarCatch(START)).toEqual({ state: "busy" });
    expect(h.db.runs.size).toBe(11);
  });

  it("Slow the clock: no finish after the deadline, however slowly the round was played", async () => {
    signIn(IVAN);
    const r = await started();
    h.now += 128000;
    expect((await finishStarCatch({ runId: r.runId, taps: aimedTaps(r.seed, "wide") })).state).toBe("done");
    const s = await started();
    h.now += 128001;
    expect(await finishStarCatch({ runId: s.runId, taps: aimedTaps(s.seed, "wide") })).toEqual({ state: "expired" });
  });
});

describe("Staff and approved partners never reach the board", () => {
  it.each([
    ["Staff", { staff: true }],
    ["an approved partner", { partner: true }],
  ])("%s finishing a perfect run is not on the board, now or after a claim", async (_label, opts) => {
    signIn(BEA, opts);
    const { done } = await played("wide", (seed) => aimedTaps(seed, "wide", { dx: 10, dy: 0, reaction: 300, rainbows: true }));
    expect(done).toMatchObject({ state: "done", guest: true, notCustomer: true, onBoard: false, wouldRank: null });
    expect(await claimStarCatchRuns({ lang: "en-US" })).toEqual({ state: "nothing" });
    expect(await boardNames()).toEqual([]);
  });

  it("a Customer on the board who becomes Staff, or an approved partner by email, leaves it", async () => {
    signIn(IVAN);
    await played();
    expect(await boardNames()).toHaveLength(1);
    h.adminUsers.push({ auth_user_id: `auth-${IVAN.id}`, is_active: true });
    expect(await boardNames()).toEqual([]);
    h.adminUsers = [];
    h.partnerUsers.push({ id: "p-x", auth_user_id: null, email: IVAN.email.toUpperCase(), application_status: "approved", partner_id: null });
    expect(await boardNames()).toEqual([]);
  });
});

describe("The name step and the hide", () => {
  it.each([
    ["markup", "<b>Ivan</b>"],
    ["a script tag", "<script>alert(1)</script>"],
    ["an email address", "ivan@x.test"],
    ["digits", "Ivan2"],
    ["a zero-width space", "Iv\u200Ban"],
    ["a bidi override", "\u202EnavI"],
    ["a bidi isolate", "Ivan\u2066x\u2069"],
    ["a right-to-left mark", "Ivan\u200F"],
    ["31 code points", "a".repeat(31)],
    ["31 code points of astral letters", "\u{10400}".repeat(31)],
  ])("a first name with %s is invalid and nothing is written", async (_label, first) => {
    const nameless = customer(9, null, null);
    signIn(nameless);
    const before = stored();
    expect(await saveStarCatchName({ first, last: "" })).toEqual({ state: "invalid" });
    expect(await saveStarCatchName({ first: "Ivan", last: first })).toEqual({ state: "invalid" });
    expect(calls().filter((c) => c.name === "star_catch_set_name")).toEqual([]);
    expect(stored()).toBe(before);
  });

  it("30 code points is the longest name accepted", async () => {
    signIn(customer(9, null, null));
    expect(await saveStarCatchName({ first: "a".repeat(30), last: "" })).toMatchObject({ state: "saved" });
  });

  it("a name already stored is never overwritten", async () => {
    signIn(IVAN);
    expect(await saveStarCatchName({ first: "Mallory", last: "Mallet" })).toMatchObject({ state: "saved", shownAs: "Ivan Y." });
    expect(h.customers.find((c) => c.id === IVAN.id)).toMatchObject({ first_name: "Ivan", last_name: "Yeo" });
  });

  it("an extra customerId in the input acts only on the caller", async () => {
    signIn(MEI);
    signIn(IVAN);
    expect(await setStarCatchHidden({ hidden: true, customerId: MEI.id } as never)).toEqual({ state: "saved", hidden: true });
    expect([...h.db.hidden]).toEqual([IVAN.id]);
    expect(await saveStarCatchName({ first: "Mallory", last: "", customerId: MEI.id } as never)).toMatchObject({ state: "saved" });
    expect(h.customers.find((c) => c.id === MEI.id)).toMatchObject({ first_name: "Mei" });
    expect(JSON.stringify(calls())).not.toContain(MEI.id);
  });
});

describe("Board reads", () => {
  it("asking for 10,000 rows, a negative offset, a week in the future or a forged board version reads the usual 20 rows", async () => {
    seedPlayers(30);
    const forged = {
      range: "all",
      limit: 10000,
      p_limit: 10000,
      offset: -1,
      week: "2027-06-07",
      from: "2027-06-07T00:00:00Z",
      boardVersion: 99,
      sim_versions: [1, 2, 99],
      p_sim_versions: [99],
    };
    const b = await readStarCatchBoard(forged as never);
    expect(b.state === "ok" && b.rows.length).toBe(20);
    expect(b.state === "ok" && b.players).toBe(30);
    const boardCalls = calls().filter((c) => c.name === "star_catch_board");
    expect(boardCalls.map((c) => [c.args.p_limit, c.args.p_sim_versions])).toEqual([[20, [...BOARD_VERSIONS]]]);
    for (const range of ["2027-W23", "next", 7, null, ["all"]]) {
      expect(await readStarCatchBoard({ range } as never)).toEqual({ state: "rejected" });
    }
  });

  it("a run stored under another sim version (a forged or retired board version) is never ranked", async () => {
    signIn(IVAN);
    const { runId } = await played();
    runOf(runId).sim_version = SIM_VERSION - 1;
    expect(await boardNames()).toEqual([]);
  });
});

describe("Kill switch: star_catch_enabled set to anything but true", () => {
  it("start answers off, creates no round row and sets no cookie", async () => {
    h.enabled = false;
    expect(await startStarCatch(START)).toEqual({ state: "off" });
    signIn(IVAN);
    expect(await startStarCatch(START)).toEqual({ state: "off" });
    expect(h.db.runs.size).toBe(0);
    expect(h.cookieSets).toEqual([]);
  });

  it("a round started before the switch went off can still be finished by its deadline; nothing new starts", async () => {
    signIn(IVAN);
    const r = await started();
    h.enabled = false;
    h.now += 61000;
    expect((await finishStarCatch({ runId: r.runId, taps: aimedTaps(r.seed, "wide") })).state).toBe("done");
    expect(await startStarCatch(START)).toEqual({ state: "off" });
    expect(h.db.runs.size).toBe(1);
  });

  it("the board, the claim, the name step and the hide still answer", async () => {
    const key = "S".repeat(43);
    guest(key);
    await played();
    h.enabled = false;
    signIn(customer(9, null, null));
    h.jar.set("mp_sc_guest", key);
    expect(await claimStarCatchRuns({ lang: "en-US" })).toMatchObject({ state: "claimed", moved: 1 });
    expect(await saveStarCatchName({ first: "Nadia", last: "" })).toMatchObject({ state: "saved", shownAs: "Nadia" });
    expect((await readStarCatchBoard({ range: "all" })).state).toBe("ok");
    expect(await setStarCatchHidden({ hidden: true })).toEqual({ state: "saved", hidden: true });
    expect(await startStarCatch(START)).toEqual({ state: "off" });
  });
});

describe("Every action checks its input before any database call", () => {
  const junk: unknown[] = [undefined, null, "x", 42, [], [1, 2], { toString: () => "wide" }, Object.create(null)];
  it.each([
    ["start", (i: unknown) => startStarCatch(i as never), ["rejected"]],
    ["finish", (i: unknown) => finishStarCatch(i as never), ["rejected"]],
    ["board", (i: unknown) => readStarCatchBoard(i as never), ["rejected"]],
    ["name", (i: unknown) => saveStarCatchName(i as never), ["invalid"]],
    ["hide", (i: unknown) => setStarCatchHidden(i as never), ["rejected"]],
  ] as const)("%s: malformed input reaches no star_catch_ function", async (_label, call, states) => {
    signIn(IVAN);
    for (const input of junk) {
      const reply = (await call(input)) as { state: string };
      expect(states).toContain(reply.state);
    }
    expect(calls()).toEqual([]);
    expect(h.customers.find((c) => c.id === IVAN.id)).toMatchObject({ first_name: "Ivan" });
  });

  it("claim reads only the locale from its input and falls back to the default for anything else", async () => {
    const key = "L".repeat(43);
    guest(key);
    await played();
    signIn(customer(9, "Lin", null));
    h.jar.set("mp_sc_guest", key);
    expect(await claimStarCatchRuns({ lang: { evil: true }, customerId: MEI.id } as never)).toMatchObject({ state: "claimed", moved: 1 });
    expect(JSON.stringify(calls())).not.toContain(MEI.id);
  });
});

describe("The guest cookie", () => {
  it("is HttpOnly, Secure in production, SameSite=Lax, for the whole site and 30 days", async () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      await started();
    } finally {
      vi.unstubAllEnvs();
    }
    expect(h.cookieSets).toHaveLength(1);
    expect(h.cookieSets[0].options).toEqual({ httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 30 * DAY_MS / 1000 });
    h.jar.clear();
    await started();
    expect(h.cookieSets[1].options).toMatchObject({ httpOnly: true, secure: false, sameSite: "lax" });
  });
});
