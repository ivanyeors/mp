import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createStarCatchDb, displayName } from "@/.claude/skills/preview/fixtures/star-catch.mjs";
import { RUNS_CAP, compareBests, countPlay, readFinishedRuns, readStaffBoard, readStarCatchFigures, type BestRow, type RunRow } from "@/lib/analytics/star-catch";
import type { StarCatchFigures } from "@/lib/analytics/star-catch-shape";
import { publicName } from "@/lib/star-catch/server";
import { BOARD_VERSIONS } from "@/lib/star-catch/version";
import { ANALYTICS_TABS, STAR_CATCH_PERIOD_NOTE, analyticsTabText, parseAnalyticsTab } from "../tabs";

type Customer = { id: string; email: string; first_name: string | null; last_name: string | null; auth_user_id?: string | null };
type FakeRun = Record<string, unknown> & { id: string; finished_at: number | null; status: string };
type Fake = ReturnType<typeof createStarCatchDb>;

const h = vi.hoisted(() => ({
  permissions: [] as string[],
  db: null as unknown,
}));

vi.mock("@/lib/auth/admin", () => ({
  assertAdmin: vi.fn(async (permission: string) => {
    if (!h.permissions.includes(permission)) throw new Error("Forbidden");
    return { email: "staff@example.com", permissions: new Set(h.permissions) };
  }),
}));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => h.db }));

const { getStarCatchFigures } = await import("../star-catch-actions");
const { StarCatchView } = await import("../StarCatchTab");

const VERSION = BOARD_VERSIONS[0];
const NOW = Date.parse("2026-12-23T04:00:00Z");
const MONDAY = Date.parse("2026-12-20T16:00:00Z");
const HOUR = 3_600_000;

const id = (prefix: string, i: number) => `${prefix}-0000-4000-8000-${String(i).padStart(12, "0")}`;

interface Harness {
  fake: Fake;
  customers: Customer[];
  reads: string[];
  orders: [string, boolean][];
  limits: number[];
  fail: { code: string; message: string } | null;
  runPages: number;
  afterRunPage: ((page: number) => void) | null;
  db: unknown;
}

function shuffled<T>(rows: T[]): T[] {
  const out = [...rows];
  for (let i = out.length - 1; i > 0; i--) {
    const j = (i * 7919 + 13) % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function harness(customers: Customer[] = []): Harness {
  const fake = createStarCatchDb({ now: () => NOW, customers: () => customers });
  const t: Harness = { fake, customers, reads: [], orders: [], limits: [], fail: null, runPages: 0, afterRunPage: null, db: null };
  const settle = <T,>(make: () => { data: T; count?: number }) => ({
    then(resolve: (v: unknown) => void, reject: (e: unknown) => void) {
      try {
        if (t.fail) return resolve({ data: null, error: t.fail, count: null });
        const { data, count } = make();
        resolve({ data, error: null, count: count ?? null });
      } catch (e) {
        reject(e);
      }
    },
  });
  t.db = {
    rpc(fn: string, args: Record<string, unknown>) {
      t.reads.push(fn);
      const run = () => {
        const rows = (fake.rpc as Record<string, (a: Record<string, unknown>) => unknown>)[fn](args) as unknown[];
        return { data: shuffled(rows), count: rows.length };
      };
      const builder = {
        order(column: string, opts: { ascending: boolean }) {
          t.orders.push([column, opts.ascending]);
          return builder;
        },
        limit(n: number) {
          t.limits.push(n);
          return settle(run);
        },
      };
      return builder;
    },
    from(table: string) {
      t.reads.push(table);
      const rows = (): Record<string, unknown>[] => {
        if (table === "star_catch_blocks") return [...fake.blocks].map((customer_id) => ({ customer_id }));
        if (table === "star_catch_hidden") return [...fake.hidden].map((customer_id) => ({ customer_id }));
        return [...fake.runs.values()].map((r) => ({
          ...r,
          finished_at: typeof r.finished_at === "number" ? new Date(r.finished_at).toISOString() : null,
        }));
      };
      let filtered = () => rows();
      const narrow = (keep: (r: Record<string, unknown>) => boolean) => {
        const before = filtered;
        filtered = () => before().filter(keep);
        return builder;
      };
      const page = (cut: (all: Record<string, unknown>[]) => Record<string, unknown>[]) =>
        settle(() => {
          const data = cut(filtered());
          if (table === "star_catch_runs") {
            t.runPages += 1;
            t.afterRunPage?.(t.runPages);
          }
          return { data };
        });
      const builder = {
        select() {
          return builder;
        },
        eq(column: string, value: unknown) {
          return narrow((r) => r[column] === value);
        },
        gt(column: string, value: string) {
          return narrow((r) => String(r[column]) > value);
        },
        gte(column: string, value: string) {
          return narrow((r) => Date.parse(String(r[column])) >= Date.parse(value));
        },
        order(column: string, opts: { ascending: boolean }) {
          const before = filtered;
          const sign = opts.ascending ? 1 : -1;
          filtered = () => [...before()].sort((a, b) => (String(a[column]) < String(b[column]) ? -sign : String(a[column]) > String(b[column]) ? sign : 0));
          return builder;
        },
        range(from: number, to: number) {
          return page((all) => all.slice(from, to + 1));
        },
        limit(n: number) {
          return page((all) => all.slice(0, n));
        },
        then(resolve: (v: unknown) => void, reject: (e: unknown) => void) {
          return settle(() => ({ data: filtered() })).then(resolve, reject);
        },
      };
      return builder;
    },
  };
  return t;
}

function addRun(
  t: Harness,
  runId: string,
  owner: { customer_id?: string; guest_key_hash?: string },
  score: number,
  finishedAt: number,
  more: Partial<FakeRun> = {},
) {
  t.fake.runs.set(runId, {
    id: runId,
    customer_id: owner.customer_id ?? null,
    guest_key_hash: owner.guest_key_hash ?? null,
    status: "finished",
    sim_version: VERSION,
    field: "wide",
    seed: 1,
    started_at: finishedAt - 61_000,
    deadline_at: finishedAt + 67_000,
    finished_at: finishedAt,
    taps: [],
    taps_sha256: "0".repeat(64),
    score,
    stats: { score },
    eligible: true,
    flags: 0,
    claimed_at: null,
    ...more,
  });
}

const customer = (i: number, first: string | null, last: string | null): Customer => ({
  id: id("c0000000", i),
  email: `p${i}@x.test`,
  first_name: first,
  last_name: last,
});

function tiedField(): Harness {
  const people = [
    customer(1, "Mei", "Tan"),
    customer(2, "Arjun", "Kumar"),
    customer(3, "Hana", "lim"),
    customer(4, "Zoë", "Ng"),
    customer(5, "\u202EEvil\u202C", "Doe"),
    customer(6, "Bartholomew-Alexander", "Smith"),
    customer(7, "Kai", null),
    customer(8, null, "Nameless"),
  ];
  const t = harness(people);
  const at = MONDAY + 30 * HOUR;
  addRun(t, id("a0000000", 9), { customer_id: people[0].id }, 5000, at);
  addRun(t, id("a0000000", 1), { customer_id: people[1].id }, 5000, at);
  addRun(t, id("a0000000", 5), { customer_id: people[2].id }, 5000, at - 1);
  addRun(t, id("a0000000", 2), { customer_id: people[3].id }, 7000, at);
  addRun(t, id("a0000000", 3), { customer_id: people[3].id }, 7000, at - HOUR);
  addRun(t, id("a0000000", 4), { customer_id: people[4].id }, 300, MONDAY - 3 * 24 * HOUR);
  addRun(t, id("a0000000", 6), { customer_id: people[5].id }, 300, MONDAY - 3 * 24 * HOUR);
  addRun(t, id("a0000000", 7), { customer_id: people[6].id }, 9000, MONDAY - HOUR);
  addRun(t, id("a0000000", 8), { customer_id: people[7].id }, 9999, at);
  return t;
}

const publicBoard = (t: Harness, week: boolean) =>
  (
    t.fake.rpc.star_catch_board({ p_customer_id: null, p_week: week, p_limit: 100, p_sim_versions: BOARD_VERSIONS }) as {
      rank: number;
      name: string;
      score: number;
    }[]
  ).map((r) => ({ rank: Number(r.rank), name: publicName(r.name), score: r.score }));

describe("the Star catch tab", () => {
  it("is the last Analytics tab, opens from ?tab=star-catch and asks its question", () => {
    expect(ANALYTICS_TABS.at(-1)).toBe("star-catch");
    expect(parseAnalyticsTab("star-catch")).toBe("star-catch");
    expect(parseAnalyticsTab(["star-catch", "sales"])).toBe("star-catch");
    expect(parseAnalyticsTab("star_catch")).toBe("sales");
    expect(analyticsTabText("star-catch", false)).toEqual({
      label: "Star catch",
      question: "Who leads the Star catch leaderboard, and how much is the game played?",
    });
    expect(STAR_CATCH_PERIOD_NOTE).toMatch(/^The period doesn't apply here: This week starts every Monday at 00:00 Singapore time/);
  });
});

describe("the staff leaderboard read", () => {
  it.each([
    ["this week", true],
    ["all time", false],
  ])("ranks %s exactly as the public board does, ties included", async (_label, week) => {
    const t = tiedField();
    const staff = await readStaffBoard(t.db as never, week, true);
    expect(staff.rows.map((r) => ({ rank: r.rank, name: r.name, score: r.score }))).toEqual(publicBoard(t, week));
    expect(staff.players).toBe(publicBoard(t, week).length);
  });

  it("breaks equal stardust by the earlier finish, then by the run id, as star_catch_board does", async () => {
    const t = tiedField();
    const rows = (await readStaffBoard(t.db as never, true, true)).rows;
    expect(rows.map((r) => [r.rank, r.name, r.score])).toEqual([
      [1, "Zoë N.", 7000],
      [2, "Hana L.", 5000],
      [3, "Arjun K.", 5000],
      [4, "Mei T.", 5000],
    ]);
    expect(rows[0].finishedAt).toBe(new Date(MONDAY + 29 * HOUR).toISOString());
  });

  it("asks the database for the top 100 in board order, so a long board is cut at the right place", async () => {
    const t = tiedField();
    await readStaffBoard(t.db as never, false, true);
    expect(t.orders).toEqual([
      ["score", false],
      ["finished_at", true],
      ["run_id", true],
    ]);
    expect(t.limits).toEqual([100]);
  });

  it("keeps 100 rows of a longer board and counts every player on it", async () => {
    const people = Array.from({ length: 105 }, (_, i) => customer(i + 1, `P${String.fromCharCode(97 + (i % 26))}`, "Q"));
    const t = harness(people);
    people.forEach((p, i) => addRun(t, id("b0000000", i + 1), { customer_id: p.id }, 1000 + (i % 7) * 10, MONDAY + HOUR + (i % 3)));
    const staff = await readStaffBoard(t.db as never, false, true);
    expect(staff.players).toBe(105);
    expect(staff.rows).toHaveLength(100);
    expect(staff.rows.map((r) => [r.rank, r.name, r.score])).toEqual(publicBoard(t, false).slice(0, 100).map((r) => [r.rank, r.name, r.score]));
  });

  it("orders by the database's microseconds, which a plain date parse would drop", () => {
    const row = (run: string, at: string): BestRow => ({ customer_id: "c", run_id: run, score: 10, finished_at: at, name: "A" });
    const later = row("a", "2026-12-21T03:04:05.123457+00:00");
    const earlier = row("b", "2026-12-21T03:04:05.123456+00:00");
    expect([later, earlier].sort(compareBests)).toEqual([earlier, later]);
    expect(compareBests(row("a", "2026-12-21T03:04:05+00:00"), row("b", "2026-12-21T03:04:05.000001+00:00"))).toBeLessThan(0);
  });

  it("shows names as the public board does: first name and last initial, cleaned, never the last name", async () => {
    const t = tiedField();
    const all = (await readStaffBoard(t.db as never, false, true)).rows;
    for (const r of all) {
      const c = t.customers.find((p) => p.id === r.customerId) as Customer;
      expect(r.name).toBe(publicName(displayName(c.first_name, c.last_name) as string));
      if (c.last_name && c.last_name.length > 1) expect(r.name).not.toContain(c.last_name);
    }
    expect(all.map((r) => r.name)).toContain("Evil D.");
    expect(all.map((r) => r.name)).toContain("Bartholomew-Alex S.");
    expect(all.map((r) => r.name)).toContain("Kai");
    expect(all.some((r) => r.name.includes("Nameless"))).toBe(false);
  });

  it("leaves out hidden and blocked Customers, as the public board does", async () => {
    const t = tiedField();
    t.fake.hidden.add(t.customers[0].id);
    t.fake.blocks.add(t.customers[3].id);
    const staff = await readStaffBoard(t.db as never, true, true);
    expect(staff.rows.map((r) => r.name)).toEqual(["Hana L.", "Arjun K."]);
    expect(staff.rows.map((r) => ({ rank: r.rank, name: r.name, score: r.score }))).toEqual(publicBoard(t, true));
  });
});

describe("how much it is played", () => {
  const run = (over: Partial<RunRow>): RunRow => ({
    id: "r",
    customer_id: null,
    guest_key_hash: null,
    eligible: true,
    sim_version: VERSION,
    finished_at: "2026-12-21T00:00:00Z",
    ...over,
  });

  it("counts rounds, Customers and guests apart, and each round kept off the board once, by its first reason", () => {
    const older = BOARD_VERSIONS.includes(VERSION - 1) ? 0 : VERSION - 1;
    const counts = countPlay(
      [
        run({ customer_id: "c1" }),
        run({ customer_id: "c1" }),
        run({ customer_id: "c2", eligible: false }),
        run({ customer_id: "blocked", eligible: false }),
        run({ customer_id: "hidden" }),
        run({ customer_id: "hidden", sim_version: older }),
        run({ guest_key_hash: "g1" }),
        run({ guest_key_hash: "g1", eligible: false }),
        run({ guest_key_hash: "g2" }),
      ],
      new Set(["blocked"]),
      new Set(["hidden"]),
    );
    expect(counts).toEqual({
      rounds: 9,
      customers: 4,
      guests: 2,
      keptOff: { olderRules: 1, blocked: 1, hidden: 1, flagged: 2 },
    });
  });

  it("splits this week from all time at Monday 00:00 Singapore time", async () => {
    const t = harness([customer(1, "Mei", "Tan")]);
    addRun(t, id("d0000000", 1), { customer_id: t.customers[0].id }, 100, MONDAY);
    addRun(t, id("d0000000", 2), { customer_id: t.customers[0].id }, 200, MONDAY - 1);
    addRun(t, id("d0000000", 3), { guest_key_hash: "f".repeat(64) }, 300, MONDAY - 1);
    t.fake.runs.set(id("d0000000", 4), { ...(t.fake.runs.get(id("d0000000", 1)) as FakeRun), id: id("d0000000", 4), status: "open", finished_at: null });
    const figures = await readStarCatchFigures(t.db as never, { withCustomers: false, now: NOW });
    expect(figures.state).toBe("ready");
    if (figures.state !== "ready") return;
    expect(figures.weekStartsAt).toBe(new Date(MONDAY).toISOString());
    expect(figures.weekResetsAt).toBe(new Date(MONDAY + 7 * 24 * HOUR).toISOString());
    expect(figures.played.week).toMatchObject({ rounds: 1, customers: 1, guests: 0 });
    expect(figures.played.allTime).toMatchObject({ rounds: 3, customers: 1, guests: 1 });
    expect(figures.capped).toEqual({ week: false, allTime: false });
  });

  const bulk = (t: Harness, count: number, thisWeek: (i: number) => boolean) => {
    for (let i = 0; i < count; i++) {
      const runId = `${(Math.imul(i + 1, 2654435761) >>> 0).toString(16).padStart(8, "0")}-0000-4000-8000-${String(i).padStart(12, "0")}`;
      addRun(t, runId, { guest_key_hash: String(i % 97).padStart(64, "0") }, 10, thisWeek(i) ? MONDAY + HOUR : MONDAY - HOUR);
    }
  };

  it("counts this week exactly when all time is past the cap, and says only All time was capped", async () => {
    const t = harness();
    bulk(t, 60_000, (i) => i % 6 === 0);
    const figures = await readStarCatchFigures(t.db as never, { withCustomers: false, now: NOW });
    if (figures.state !== "ready") throw new Error("expected figures");
    expect(figures.played.week.rounds).toBe(10_000);
    expect(figures.played.allTime.rounds).toBe(RUNS_CAP);
    expect(figures.capped).toEqual({ week: false, allTime: true });
    expect(html(figures, null)).toContain("All time is counted from 50,000 of their rounds, not all of them.");
  }, 60_000);

  it("is not capped at exactly 50,000 rounds, and is past it at 50,001", async () => {
    const t = harness();
    bulk(t, RUNS_CAP, () => true);
    const exact = await readFinishedRuns(t.db as never, null);
    expect(exact.runs).toHaveLength(RUNS_CAP);
    expect(exact.capped).toBe(false);
    expect(new Set(exact.runs.map((r) => r.id)).size).toBe(RUNS_CAP);
    addRun(t, "ffffffff-0000-4000-8000-000000000000", { guest_key_hash: "e".repeat(64) }, 10, MONDAY + HOUR);
    const over = await readFinishedRuns(t.db as never, null);
    expect(over.runs).toHaveLength(RUNS_CAP);
    expect(over.capped).toBe(true);
  }, 60_000);

  it("counts every round once when one is swept or finishes while the pages are read", async () => {
    const swept = harness();
    bulk(swept, 2_500, () => true);
    const first = [...swept.fake.runs.keys()].sort()[0];
    swept.afterRunPage = (n) => {
      if (n === 1) swept.fake.runs.delete(first);
    };
    const a = await readFinishedRuns(swept.db as never, null);
    expect(a.runs).toHaveLength(2_500);
    expect(new Set(a.runs.map((r) => r.id)).size).toBe(2_500);

    const finishing = harness();
    bulk(finishing, 2_500, () => true);
    finishing.afterRunPage = (n) => {
      if (n === 1) addRun(finishing, "00000000-0000-4000-8000-999999999999", { guest_key_hash: "d".repeat(64) }, 10, MONDAY + HOUR);
    };
    const b = await readFinishedRuns(finishing.db as never, null);
    expect(new Set(b.runs.map((r) => r.id)).size).toBe(b.runs.length);
    expect(b.runs).toHaveLength(2_500);
  });

  it("says the functions are missing when the database has no Star catch, and throws on any other failure", async () => {
    const t = harness();
    t.fail = { code: "PGRST202", message: "Could not find the function public.star_catch_bests" };
    expect(await readStarCatchFigures(t.db as never, { withCustomers: true, now: NOW })).toEqual({ state: "missing" });
    t.fail = { code: "PGRST205", message: "Could not find the table 'public.star_catch_runs'" };
    expect(await readStarCatchFigures(t.db as never, { withCustomers: true, now: NOW })).toEqual({ state: "missing" });
    t.fail = { code: "57014", message: "canceling statement due to statement timeout" };
    await expect(readStarCatchFigures(t.db as never, { withCustomers: true, now: NOW })).rejects.toThrow("statement timeout");
  });
});

describe("the Star catch action", () => {
  beforeEach(() => {
    h.permissions = [];
  });

  it("refuses a caller without Analytics, even one with Customers, and reads nothing", async () => {
    const t = tiedField();
    h.db = t.db;
    h.permissions = ["customers", "customers-edit"];
    await expect(getStarCatchFigures()).rejects.toThrow("Forbidden");
    expect(t.reads).toEqual([]);
  });

  it("gives the Customer of each row only to a caller who also has Customers", async () => {
    const t = tiedField();
    h.db = t.db;
    h.permissions = ["analytics"];
    const plain = await getStarCatchFigures();
    if (plain.state !== "ready") throw new Error("expected figures");
    expect(plain.allTime.rows.length).toBeGreaterThan(0);
    expect([...plain.week.rows, ...plain.allTime.rows].every((r) => r.customerId === null)).toBe(true);
    expect(JSON.stringify(plain)).not.toContain("c0000000-");
    expect(JSON.stringify(plain)).not.toContain("@x.test");

    h.permissions = ["analytics", "customers"];
    const linked = await getStarCatchFigures();
    if (linked.state !== "ready") throw new Error("expected figures");
    expect(linked.week.rows.map((r) => r.customerId)).toEqual([4, 3, 2, 1].map((i) => id("c0000000", i)));
  });
});

const ready = (withIds: boolean): StarCatchFigures => ({
  state: "ready",
  week: {
    rows: [
      { rank: 1, name: "Mei T.", score: 11240, finishedAt: "2026-12-22T06:05:00.123456+00:00", customerId: withIds ? id("c0000000", 1) : null },
      { rank: 2, name: "Arjun K.", score: 8630, finishedAt: "2026-12-21T02:00:00+00:00", customerId: withIds ? id("c0000000", 2) : null },
    ],
    players: 2,
  },
  allTime: {
    rows: [{ rank: 1, name: "Mei T.", score: 11240, finishedAt: "2026-12-22T06:05:00+00:00", customerId: withIds ? id("c0000000", 1) : null }],
    players: 140,
  },
  played: {
    week: { rounds: 12, customers: 2, guests: 3, keptOff: { olderRules: 0, blocked: 1, hidden: 0, flagged: 2 } },
    allTime: { rounds: 1234, customers: 40, guests: 90, keptOff: { olderRules: 7, blocked: 1, hidden: 3, flagged: 2 } },
  },
  weekStartsAt: new Date(MONDAY).toISOString(),
  weekResetsAt: new Date(MONDAY + 7 * 24 * HOUR).toISOString(),
  capped: { week: false, allTime: false },
});

const html = (figures: StarCatchFigures | null, customersHref: string | null) =>
  renderToStaticMarkup(<StarCatchView figures={figures} customersHref={customersHref} />);

describe("the Star catch view", () => {
  it("links each name to its Customer with Customers, and draws plain names without", () => {
    const linked = html(ready(true), "/en-sg/settings/customers");
    expect([...linked.matchAll(/<a href="([^"]+)"/g)].map((m) => m[1])).toEqual([
      `/en-sg/settings/customers/${id("c0000000", 1)}`,
      `/en-sg/settings/customers/${id("c0000000", 2)}`,
    ]);
    expect(linked).toContain("Choose a name to open the Customer.");

    for (const plain of [html(ready(false), null), html(ready(true), null), html(ready(false), "/en-sg/settings/customers")]) {
      expect(plain).not.toContain("<a ");
      expect(plain).toContain("Mei T.");
    }
    expect(html(ready(false), null)).not.toContain("Choose a name");
  });

  it("shows place, name, stardust and when the round finished, in Singapore time", () => {
    const out = html(ready(false), null);
    expect(out).toMatch(/data-rank="1"[\s\S]*?>1<[\s\S]*?Mei T\.[\s\S]*?11,240/);
    expect(out).toContain("22 Dec 2026, 2:05");
    expect(out).toContain("2 players on this board.");
  });

  it("says when the week started and starts again, and how much was played and kept off", () => {
    const out = html(ready(false), null);
    expect(out).toContain("This week started Mon, 21 Dec at 00:00 and starts again Mon, 28 Dec at 00:00, Singapore time.");
    expect(out).toContain("A new week starts every Monday at 00:00, Singapore time.");
    expect(out).toMatch(/Rounds finished<\/th><td[^>]*>12<\/td><td[^>]*>1,234</);
    expect(out).toMatch(/Customers who played<\/th><td[^>]*>2<\/td><td[^>]*>40</);
    expect(out).toMatch(/Guests who played<\/th><td[^>]*>3<\/td><td[^>]*>90</);
    expect(out).toMatch(/Rounds kept off the board<\/th><td[^>]*>3<\/td><td[^>]*>13</);
    expect(out).toMatch(/Blocked by Staff<\/th><td[^>]*>1<\/td><td[^>]*>1</);
  });

  it("has an empty state, a missing-database state and a failed load", () => {
    const empty: StarCatchFigures = {
      ...(ready(false) as Extract<StarCatchFigures, { state: "ready" }>),
      week: { rows: [], players: 0 },
      allTime: { rows: [], players: 0 },
      played: {
        week: { rounds: 0, customers: 0, guests: 0, keptOff: { olderRules: 0, blocked: 0, hidden: 0, flagged: 0 } },
        allTime: { rounds: 0, customers: 0, guests: 0, keptOff: { olderRules: 0, blocked: 0, hidden: 0, flagged: 0 } },
      },
    };
    const none = html(empty, null);
    expect(none).toContain("No one has finished a round yet.");
    expect(none).toContain("No one is on the board this week yet.");
    expect(none).not.toContain("data-rank");

    expect(html({ state: "missing" }, null)).toContain("Star catch isn&#x27;t set up in this database yet");
    expect(html(null, null)).toContain("Couldn&#x27;t load Star catch.");
  });
});
