import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  AHREFS_DR_FREE_URL,
  createSupabaseAhrefsDrStore,
  MAX_COMPETITORS,
  parseDomainRatings,
  runAhrefsDr,
  type AhrefsDrStore,
  type AuthorityRow,
} from "@/lib/seo-metrics/ahrefs-dr";
import { weeklyRunDue, type SourceRun } from "@/lib/seo-metrics/source-runs";

const MONDAY = "2026-12-07T02:00:05.000Z";

function memoryStore(competitors: string[] = [], run: SourceRun | null = null) {
  const rows: AuthorityRow[] = [];
  const runs: SourceRun[] = run ? [run] : [];
  const store: AhrefsDrStore = {
    async last() {
      return runs.at(-1) ?? null;
    },
    async record(r) {
      runs.push(r);
    },
    async competitors() {
      return competitors;
    },
    async upsert(batch) {
      rows.push(...batch);
    },
  };
  return { store, rows, runs };
}

function fakeAhrefs(response: () => Response) {
  const calls: { url: string; body: unknown; auth: string | null }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({
      url,
      body: JSON.parse(String(init.body)),
      auth: new Headers(init.headers).get("authorization"),
    });
    return response();
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

const answer = (targets: { target: string; domain_rating: number | null }[]) =>
  Response.json({ domain_rating: { license: "https://ahrefs.com/legal/domain-rating-license", targets } });

describe("the weekly cadence on a daily cron", () => {
  it("runs on day 0, 7 and 14 of three weeks of daily ticks, never in between", () => {
    let okAt: string | null = null;
    const ranOn: number[] = [];
    for (let day = 0; day < 21; day++) {
      const now = new Date(Date.parse(MONDAY) + day * 86_400_000 + ((day % 3) - 1) * 20 * 60_000).toISOString();
      if (weeklyRunDue(okAt, now)) {
        ranOn.push(day);
        okAt = now;
      }
    }
    expect(ranOn).toEqual([0, 7, 14]);
  });
});

describe("free Domain Rating", () => {
  it("parses one row per target and skips a target Ahrefs has no rating for (never stores 0)", () => {
    const rows = parseDomainRatings(
      {
        domain_rating: {
          targets: [
            { target: "mpillow.com", domain_rating: 12.5 },
            { target: "https://www.rival.sg/", domain_rating: 31 },
            { target: "unknown.sg", domain_rating: null },
          ],
        },
      },
      "2026-12-07",
    );
    expect(rows).toEqual([
      { date: "2026-12-07", provider: "ahrefs", target: "mpillow.com", metric: "domain_rating", version: "dr3", value: 12.5 },
      { date: "2026-12-07", provider: "ahrefs", target: "rival.sg", metric: "domain_rating", version: "dr3", value: 31 },
    ]);
  });

  it("asks once for our domain plus the competitors, with the key as a Bearer token", async () => {
    const { store, rows, runs } = memoryStore(["rival.sg", "www.other.com"]);
    const { fetchImpl, calls } = fakeAhrefs(() =>
      answer([
        { target: "mpillow.com", domain_rating: 12 },
        { target: "rival.sg", domain_rating: 30 },
        { target: "other.com", domain_rating: 40 },
      ]),
    );
    const result = await runAhrefsDr(store, { now: MONDAY, apiKey: "k-123", fetchImpl });
    expect(calls).toEqual([
      { url: AHREFS_DR_FREE_URL, body: { targets: ["mpillow.com", "rival.sg", "other.com"], version: "dr3" }, auth: "Bearer k-123" },
    ]);
    expect(rows.map((r) => [r.target, r.value])).toEqual([
      ["mpillow.com", 12],
      ["rival.sg", 30],
      ["other.com", 40],
    ]);
    expect(result).toEqual({ ok: true, targets: 3, stored: 3 });
    expect(runs.at(-1)).toEqual({ source: "ahrefs_dr", ran_at: MONDAY, ok_at: MONDAY, note: null });
  });

  it("with 25 competitors tracked, asks once for our domain plus the 20 added first", async () => {
    const tracked = Array.from({ length: 25 }, (_, i) => `rival${String(i).padStart(2, "0")}.sg`);
    const { store } = memoryStore(tracked);
    const { fetchImpl, calls } = fakeAhrefs(() => answer([]));
    const result = await runAhrefsDr(store, { now: MONDAY, apiKey: "k-123", fetchImpl });
    expect(MAX_COMPETITORS).toBe(20);
    expect(calls).toHaveLength(1);
    expect((calls[0]!.body as { targets: string[] }).targets).toEqual(["mpillow.com", ...tracked.slice(0, 20)]);
    expect(result).toMatchObject({ targets: 21 });
  });

  it("reads only active competitors, oldest first, so the ones over the limit are the newest", async () => {
    const steps: unknown[][] = [];
    const query = {
      select: (...a: unknown[]) => (steps.push(["select", ...a]), query),
      eq: (...a: unknown[]) => (steps.push(["eq", ...a]), query),
      order: (...a: unknown[]) => (steps.push(["order", ...a]), query),
      then: (resolve: (v: unknown) => void) => resolve({ data: [{ domain: "a.sg" }, { domain: "b.sg" }], error: null }),
    };
    const admin = { from: (table: string) => (steps.push(["from", table]), query) } as unknown as SupabaseClient;
    expect(await createSupabaseAhrefsDrStore(admin).competitors()).toEqual(["a.sg", "b.sg"]);
    expect(steps).toEqual([
      ["from", "seo_competitors"],
      ["select", "domain"],
      ["eq", "active", true],
      ["order", "created_at", { ascending: true }],
      ["order", "domain", { ascending: true }],
    ]);
  });

  it("does not call Ahrefs again in the same week", async () => {
    const { store } = memoryStore([], { source: "ahrefs_dr", ran_at: MONDAY, ok_at: MONDAY, note: null });
    const { fetchImpl, calls } = fakeAhrefs(() => answer([]));
    const thursday = "2026-12-10T02:00:00.000Z";
    expect(await runAhrefsDr(store, { now: thursday, apiKey: "k", fetchImpl })).toEqual({ ok: true, skipped: "ran this week" });
    expect(calls).toHaveLength(0);
  });

  it("on a refused key stores nothing, reports the status, and tries again the next day", async () => {
    const lastWeek = "2026-11-30T02:00:00.000Z";
    const { store, rows, runs } = memoryStore([], { source: "ahrefs_dr", ran_at: lastWeek, ok_at: lastWeek, note: null });
    const { fetchImpl } = fakeAhrefs(() => new Response('["Error","Forbidden"]', { status: 403 }));
    const result = await runAhrefsDr(store, { now: MONDAY, apiKey: "bad", fetchImpl });
    expect(result).toMatchObject({ ok: false, stored: 0 });
    expect("error" in result && result.error).toContain("403");
    expect(rows).toHaveLength(0);
    expect(runs.at(-1)).toMatchObject({ ran_at: MONDAY, ok_at: lastWeek });
    expect(weeklyRunDue(runs.at(-1)!.ok_at, "2026-12-08T02:00:00.000Z")).toBe(true);
  });
});
