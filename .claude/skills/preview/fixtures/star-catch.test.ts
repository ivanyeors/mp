import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isResult } from "@/lib/star-catch/store";
import starCatch, { BLOCKED, GUEST_SCORE, HIDING, NAMELESS, OTHER_GUESTS, PLAYER_47, PREVIEW_GUEST_KEY, weekStart } from "./star-catch.mjs";

type Rpc = Record<string, (args: Record<string, unknown>, ctx: { tables: Record<string, unknown[]> }) => unknown>;
type Row = Record<string, unknown>;

const V = [2];
const PINNED: [string, string][] = [
  ["mid-week (Wednesday 12:00 Singapore time)", "2026-12-23T04:00:00Z"],
  ["Monday 00:03 Singapore time", "2026-12-27T16:03:00Z"],
  ["Monday 00:30 Singapore time", "2026-12-27T16:30:00Z"],
  ["Sunday 23:59 Singapore time", "2026-12-27T15:59:00Z"],
  ["the very start of a week", "2026-12-27T16:00:00Z"],
];

function load(scenario = "default") {
  const out = starCatch({ scenario, now: new Date() }) as {
    tables: Record<string, unknown[]>;
    views: Record<string, () => Row[]>;
    rpc: Rpc;
    users: { id: string; email: string }[];
  };
  const ctx = { tables: structuredClone(out.tables) };
  const call = (fn: string, args: Record<string, unknown>) => out.rpc[fn](args, ctx) as Row[];
  return { ...out, ctx, call };
}

const guestHash = createHash("sha256").update(PREVIEW_GUEST_KEY).digest("hex");
const board = (f: ReturnType<typeof load>, week: boolean, customer: string | null = null) =>
  f.call("star_catch_board", { p_customer_id: customer, p_week: week, p_limit: 20, p_sim_versions: V });

describe.each(PINNED)("the leaderboard preview fixtures at %s", (_label, at) => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(at));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("every seeded round of this week finishes inside the Singapore week and not after now", () => {
    const now = Date.now();
    for (const scenario of ["default", "star-catch-crowded"]) {
      const f = load(scenario);
      const finished = (f.ctx.tables.customers as { id: string }[]).flatMap((c) =>
        f.call("star_catch_bests", { p_week: false, p_sim_versions: V }).filter((b) => b.customer_id === c.id),
      );
      expect(finished.length).toBeGreaterThan(0);
      for (const b of finished) {
        const t = Date.parse(String(b.finished_at));
        expect(t).toBeGreaterThanOrEqual(weekStart(now));
        expect(t).toBeLessThanOrEqual(now);
      }
      expect(board(f, true).length).toBe(board(f, false).length);
    }
  });

  it("a guest with a finished round: the cookie key is a valid guest key and owns one round of 3,960 that would be 4th", () => {
    expect(PREVIEW_GUEST_KEY).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const f = load();
    const [viewer] = f.call("star_catch_viewer", { p_customer_id: null, p_guest_key_hash: guestHash, p_sim_versions: V });
    expect(viewer).toEqual({ best: GUEST_SCORE, shown_as: null, hidden: false });
    expect(f.call("star_catch_place", { p_score: GUEST_SCORE, p_week: true, p_sim_versions: V })).toBe(4);
    const [claim] = f.call("star_catch_claim", { p_customer_id: PLAYER_47.id, p_guest_key_hash: guestHash });
    expect(claim).toMatchObject({ moved: 1 });
    const [standing] = f.call("star_catch_standing", {
      p_run_id: claim.best_run_id,
      p_customer_id: PLAYER_47.id,
      p_guest_key_hash: null,
      p_sim_versions: V,
    });
    expect(isResult(standing.stats)).toBe(true);
    expect(standing).toMatchObject({ score: GUEST_SCORE, on_board: true, shown_as: "Priya N.", week_rank: 4 });
  });

  it("a Customer with no first name can sign in, has a round, is off the board, and can be named", () => {
    const f = load();
    const user = f.users.find((u) => u.email === NAMELESS.email)!;
    expect(f.ctx.tables.customers).toContainEqual(expect.objectContaining({ id: NAMELESS.id, auth_user_id: user.id, first_name: null }));
    const [viewer] = f.call("star_catch_viewer", { p_customer_id: NAMELESS.id, p_guest_key_hash: null, p_sim_versions: V });
    expect(viewer).toEqual({ best: NAMELESS.score, shown_as: null, hidden: false });
    expect(board(f, true, NAMELESS.id).some((r) => r.is_viewer)).toBe(false);
    expect(f.call("star_catch_set_name", { p_customer_id: NAMELESS.id, p_first: "Nadia", p_last: "Rahman" })).toBe("Nadia R.");
    expect(board(f, true, NAMELESS.id).find((r) => r.is_viewer)).toMatchObject({ name: "Nadia R.", score: NAMELESS.score });
  });

  it("star-catch-crowded: the 47th Customer is 47th this week and of all time, and the board sends their row and the one above", () => {
    const f = load("star-catch-crowded");
    expect(f.users.map((u) => u.email)).toContain(PLAYER_47.email);
    for (const week of [true, false]) {
      const rows = board(f, week, PLAYER_47.id);
      expect(rows.map((r) => r.rank)).toEqual([...Array.from({ length: 20 }, (_, i) => i + 1), 46, 47]);
      expect(rows.at(-1)).toMatchObject({ rank: 47, name: "Priya N.", score: PLAYER_47.score, is_viewer: true, players: 47 });
    }
    expect(board(load(), true, PLAYER_47.id).find((r) => r.is_viewer)).toMatchObject({ rank: 4 });
  });

  it("star-catch-empty-week: nobody this week, everyone of all time; the guest round is still claimable", () => {
    const f = load("star-catch-empty-week");
    expect(board(f, true)).toEqual([]);
    expect(board(f, false).map((r) => r.name)).toEqual(["Mei T.", "Arjun K.", "Hana L.", "Priya N."]);
    expect(f.call("star_catch_claim", { p_customer_id: PLAYER_47.id, p_guest_key_hash: guestHash })[0]).toMatchObject({ moved: 1 });
  });

  it("every seeded round's stats are a whole result the store accepts", () => {
    for (const scenario of ["default", "star-catch-crowded", "star-catch-empty-week"]) {
      const f = load(scenario);
      for (const r of board(f, false)) {
        expect(typeof r.name).toBe("string");
      }
      const [standing] = f.call("star_catch_standing", {
        p_run_id: "5c100000-0000-4000-8000-000000000001",
        p_customer_id: "5c000000-0000-4000-8000-000000000001",
        p_guest_key_hash: null,
        p_sim_versions: V,
      });
      expect(isResult(standing.stats)).toBe(true);
    }
  });

  it("the fake's hide acts on one existing Customer: hidden rows leave the board for everyone, and an unknown id is refused", () => {
    const f = load();
    expect(f.call("star_catch_set_hidden", { p_customer_id: PLAYER_47.id, p_hidden: true })).toBe(true);
    expect(board(f, true).map((r) => r.name)).not.toContain("Priya N.");
    expect(board(f, true, PLAYER_47.id).some((r) => r.is_viewer)).toBe(false);
    expect(f.call("star_catch_viewer", { p_customer_id: PLAYER_47.id, p_guest_key_hash: null, p_sim_versions: V })[0]).toMatchObject({
      hidden: true,
    });
    expect(() => f.call("star_catch_set_hidden", { p_customer_id: "5c999999-0000-4000-8000-000000000000", p_hidden: true })).toThrow(
      /foreign key/,
    );
    expect(f.call("star_catch_set_hidden", { p_customer_id: PLAYER_47.id, p_hidden: false })).toBe(false);
    expect(board(f, true).map((r) => r.name)).toContain("Priya N.");
  });

  it("the Analytics rounds stay off the board, and the runs, blocks and hidden views show them", () => {
    const f = load();
    expect(board(f, false).map((r) => r.name)).toEqual(["Mei T.", "Arjun K.", "Hana L.", "Priya N."]);
    expect(board(f, true).map((r) => r.score)).toEqual([11240, 8630, 4170, 2050]);
    const runs = f.views.star_catch_runs();
    expect(runs.every((r) => r.status === "finished" && typeof r.finished_at === "string")).toBe(true);
    expect(runs.filter((r) => r.customer_id === BLOCKED.id)).toHaveLength(2);
    expect(runs.filter((r) => r.customer_id === HIDING.id)).toHaveLength(2);
    expect(runs.filter((r) => r.eligible === false).length).toBeGreaterThanOrEqual(3);
    expect(new Set(runs.filter((r) => OTHER_GUESTS.includes(String(r.guest_key_hash))).map((r) => r.guest_key_hash)).size).toBe(3);
    expect(runs.some((r) => Date.parse(String(r.finished_at)) < weekStart(Date.now()))).toBe(true);
    expect(f.views.star_catch_blocks()).toEqual([expect.objectContaining({ customer_id: BLOCKED.id })]);
    expect(f.views.star_catch_hidden()).toEqual([expect.objectContaining({ customer_id: HIDING.id })]);
    expect(f.ctx.tables.customers).toEqual(expect.arrayContaining([expect.objectContaining({ id: BLOCKED.id }), expect.objectContaining({ id: HIDING.id })]));
  });

  it("star-catch-no-rounds: no round at all, so both boards and the runs are empty", () => {
    const f = load("star-catch-no-rounds");
    expect(board(f, true)).toEqual([]);
    expect(board(f, false)).toEqual([]);
    expect(f.views.star_catch_runs()).toEqual([]);
  });
});
