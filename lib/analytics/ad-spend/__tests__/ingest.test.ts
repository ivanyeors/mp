import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Ga4Client, Ga4Report, Ga4ReportQuery } from "@/lib/google/analytics-data";
import {
  AD_SPEND_DIMENSIONS,
  AD_SPEND_KEY,
  AD_SPEND_METRICS,
  createSupabaseAdSpendStore,
  parseAdSpendReport,
  planAdSpendWindow,
  runAdSpendIngest,
  runAdSpendIngestFromEnv,
  type AdSpendRow,
} from "@/lib/analytics/ad-spend/ingest";

const fixture = JSON.parse(
  readFileSync(new URL("./fixtures/ga4-ads-cost-report.json", import.meta.url), "utf8"),
) as Ga4Report;

const migration = readFileSync(
  new URL("../../../../supabase/migrations/20261206100000_ad_spend_daily.sql", import.meta.url),
  "utf8",
)
  .replace(/--.*$/gm, "")
  .toLowerCase();

const NOW = "2026-12-06T01:00:00.000Z";
const LATER = "2026-12-07T01:00:00.000Z";

const withoutFetchedAt = (rows: AdSpendRow[]) => rows.map((r) => ({ ...r, fetched_at: undefined }));

type Result = { data: unknown; error: { message: string } | null };

function postgrestValues(list: string): string[] {
  return [...list.slice(1, -1).matchAll(/"((?:[^"\\]|\\.)*)"|([^,]+)/g)].map((m) =>
    m[1] !== undefined ? m[1].replace(/\\(.)/g, "$1") : m[2]!,
  );
}

function fakeDb() {
  const table = new Map<string, AdSpendRow>();
  const keyOf = (r: AdSpendRow) => AD_SPEND_KEY.map((k) => r[k]).join("|");
  const writes: string[] = [];
  let afterNextUpsert: (() => Promise<unknown>) | null = null;

  const from = (name: string) => {
    if (name !== "ad_spend_daily") throw new Error(`unexpected table ${name}`);
    const filters: ((r: AdSpendRow) => boolean)[] = [];
    let deleting = false;
    let descendingBy: keyof AdSpendRow | null = null;
    let limit = Infinity;
    const run = (): Result => {
      const matched = [...table].filter(([, r]) => filters.every((f) => f(r)));
      if (deleting) {
        for (const [k] of matched) table.delete(k);
        writes.push(`delete ${matched.length}`);
        return { data: null, error: null };
      }
      const rows = matched.map(([, r]) => r);
      if (descendingBy) rows.sort((a, b) => String(b[descendingBy!]).localeCompare(String(a[descendingBy!])));
      return { data: rows.slice(0, limit), error: null };
    };
    const q: Record<string, unknown> = {
      select: () => q,
      delete: () => {
        deleting = true;
        return q;
      },
      eq: (c: keyof AdSpendRow, v: unknown) => {
        filters.push((r) => r[c] === v);
        return q;
      },
      in: (c: keyof AdSpendRow, vs: unknown[]) => {
        filters.push((r) => vs.includes(r[c]));
        return q;
      },
      lt: (c: keyof AdSpendRow, v: unknown) => {
        filters.push((r) => String(r[c]) < String(v));
        return q;
      },
      not: (c: keyof AdSpendRow, op: string, list: string) => {
        if (op !== "in") throw new Error(`unsupported not.${op}`);
        const vs = postgrestValues(list);
        filters.push((r) => !vs.includes(String(r[c])));
        return q;
      },
      order: (c: keyof AdSpendRow, o: { ascending: boolean }) => {
        if (o.ascending) throw new Error("only descending order is faked");
        descendingBy = c;
        return q;
      },
      limit: (n: number) => {
        limit = n;
        return q;
      },
      maybeSingle: async (): Promise<Result> => {
        const { data } = run();
        return { data: (data as AdSpendRow[])[0] ?? null, error: null };
      },
      upsert: async (rows: AdSpendRow[], o: { onConflict: string }): Promise<Result> => {
        if (o.onConflict !== AD_SPEND_KEY.join(",")) return { data: null, error: { message: `no unique key on ${o.onConflict}` } };
        if (new Set(rows.map(keyOf)).size !== rows.length) {
          return { data: null, error: { message: "ON CONFLICT DO UPDATE command cannot affect row a second time" } };
        }
        for (const r of rows) table.set(keyOf(r), { ...r });
        writes.push(`upsert ${rows.length}`);
        const hook = afterNextUpsert;
        afterNextUpsert = null;
        if (hook) await hook();
        return { data: null, error: null };
      },
      then: (resolve: (r: Result) => unknown, reject: (e: unknown) => unknown) =>
        Promise.resolve().then(run).then(resolve, reject),
    };
    return q;
  };

  const admin = { from } as unknown as SupabaseClient;
  return {
    admin,
    store: createSupabaseAdSpendStore(admin),
    writes,
    seed: (rows: AdSpendRow[]) => rows.forEach((r) => table.set(keyOf(r), { ...r })),
    rows: () => [...table.values()].sort((a, b) => keyOf(a).localeCompare(keyOf(b))),
    afterNextUpsert: (hook: () => Promise<unknown>) => {
      afterNextUpsert = hook;
    },
  };
}

function fakeGa4(report: Ga4Report) {
  const queries: Ga4ReportQuery[] = [];
  const client: Ga4Client = {
    async runReport(q) {
      queries.push(q);
      return report;
    },
  };
  return { client, queries };
}

const EXPECTED: Omit<AdSpendRow, "fetched_at">[] = [
  {
    platform: "google",
    spend_date: "2026-12-01",
    campaign_id: "21012345678",
    campaign_name: "Mpillow - Search",
    cost: 12.85,
    currency: "SGD",
    clicks: 10,
    impressions: 330,
  },
  {
    platform: "google",
    spend_date: "2026-12-01",
    campaign_id: "21098765432",
    campaign_name: "Bolsters - PMax",
    cost: 3.2,
    currency: "SGD",
    clicks: 2,
    impressions: 150,
  },
  {
    platform: "google",
    spend_date: "2026-12-02",
    campaign_id: "21012345678",
    campaign_name: "Mpillow - Search",
    cost: 0,
    currency: "SGD",
    clicks: 0,
    impressions: 45,
  },
  {
    platform: "google",
    spend_date: "2026-12-03",
    campaign_id: "(not set)",
    campaign_name: "(not set)",
    cost: 1.23,
    currency: "SGD",
    clicks: 0,
    impressions: 0,
  },
];

describe("parseAdSpendReport on a GA4 runReport response", () => {
  const rows = parseAdSpendReport(fixture, NOW);

  it("turns the response into one row per Singapore day and campaign id, cost as a number rounded to cents", () => {
    expect(withoutFetchedAt(rows)).toEqual(EXPECTED);
    expect(rows.every((r) => r.fetched_at === NOW)).toBe(true);
    for (const r of rows) {
      expect(typeof r.cost).toBe("number");
      expect(typeof r.clicks).toBe("number");
      expect(typeof r.impressions).toBe("number");
    }
    expect(rows.reduce((sum, r) => sum + r.cost, 0)).toBeCloseTo(17.28, 10);
  });

  it("keeps a campaign's zero-cost day, keeps a (not set) row with cost and drops a (not set) row without", () => {
    expect(rows.find((r) => r.spend_date === "2026-12-02" && r.campaign_id === "21012345678")?.cost).toBe(0);
    expect(rows.filter((r) => r.campaign_id === "(not set)").map((r) => r.spend_date)).toEqual(["2026-12-03"]);
  });

  it("reads columns by header name, not position", () => {
    const swapped: Ga4Report = {
      ...fixture,
      metricHeaders: [...fixture.metricHeaders!].reverse(),
      rows: fixture.rows!.map((r) => ({ ...r, metricValues: [...r.metricValues!].reverse() })),
    };
    expect(withoutFetchedAt(parseAdSpendReport(swapped, NOW))).toEqual(EXPECTED);
  });

  it("refuses a report without a currency, a non-numeric cost or a malformed date rather than storing a guess", () => {
    expect(() => parseAdSpendReport({ ...fixture, metadata: {} }, NOW)).toThrow(/currency/);
    const badCost: Ga4Report = {
      ...fixture,
      rows: [{ dimensionValues: fixture.rows![0]!.dimensionValues, metricValues: [{ value: "12,34" }, { value: "1" }, { value: "1" }] }],
    };
    expect(() => parseAdSpendReport(badCost, NOW)).toThrow(/advertiserAdCost "12,34"/);
    const badDate: Ga4Report = {
      ...fixture,
      rows: [{ dimensionValues: [{ value: "2026-12-01" }, { value: "1" }, { value: "c" }], metricValues: fixture.rows![0]!.metricValues }],
    };
    expect(() => parseAdSpendReport(badDate, NOW)).toThrow(/YYYYMMDD/);
    expect(() => parseAdSpendReport({ ...fixture, metricHeaders: [] }, NOW)).toThrow(/advertiserAdCost column/);
  });
});

describe("planAdSpendWindow", () => {
  it("loads 90 days on the first run, then re-reads 7 days back from the latest stored day", () => {
    expect(planAdSpendWindow(null, "2026-12-06")).toEqual({ startDate: "2026-09-08", endDate: "2026-12-06" });
    expect(planAdSpendWindow("2026-12-06", "2026-12-06")).toEqual({ startDate: "2026-11-30", endDate: "2026-12-06" });
    expect(planAdSpendWindow("2026-12-03", "2026-12-06")).toEqual({ startDate: "2026-11-27", endDate: "2026-12-06" });
    expect(planAdSpendWindow("2026-01-01", "2026-12-06")).toEqual({ startDate: "2026-09-08", endDate: "2026-12-06" });
  });
});

const TODAY = "2026-12-06";

describe("runAdSpendIngest", () => {
  it("asks GA4 for the verified Google Ads cost fields over the planned window", async () => {
    const { store } = fakeDb();
    const { client, queries } = fakeGa4(fixture);
    await runAdSpendIngest(store, client, { today: TODAY, now: NOW });
    await runAdSpendIngest(store, client, { today: TODAY, now: LATER });
    expect(queries).toEqual([
      { startDate: "2026-09-08", endDate: TODAY, dimensions: AD_SPEND_DIMENSIONS, metrics: AD_SPEND_METRICS },
      { startDate: "2026-11-27", endDate: TODAY, dimensions: AD_SPEND_DIMENSIONS, metrics: AD_SPEND_METRICS },
    ]);
    expect([...AD_SPEND_DIMENSIONS, ...AD_SPEND_METRICS]).toEqual([
      "date",
      "sessionGoogleAdsCampaignId",
      "sessionGoogleAdsCampaignName",
      "advertiserAdCost",
      "advertiserAdClicks",
      "advertiserAdImpressions",
    ]);
  });

  it("is idempotent: running twice over the same window leaves the same rows", async () => {
    const db = fakeDb();
    const { client } = fakeGa4(fixture);
    const first = await runAdSpendIngest(db.store, client, { today: TODAY, now: NOW });
    const once = withoutFetchedAt(db.rows());
    const second = await runAdSpendIngest(db.store, client, { today: TODAY, now: LATER });
    expect(withoutFetchedAt(db.rows())).toEqual(once);
    expect(once).toEqual(EXPECTED);
    expect(db.rows().every((r) => r.fetched_at === LATER)).toBe(true);
    expect(first).toMatchObject({ ok: true, rows: 4, currency: "SGD", timeZone: "Asia/Singapore" });
    expect(second).toMatchObject({ ok: true, rows: 4 });
  });

  it("replaces a restated day's rows and leaves a day GA4 did not return alone", async () => {
    const db = fakeDb();
    await runAdSpendIngest(db.store, fakeGa4(fixture).client, { today: TODAY, now: NOW });
    const restated: Ga4Report = {
      ...fixture,
      rows: [
        {
          dimensionValues: [{ value: "20261203" }, { value: "21012345678" }, { value: "Mpillow - Search" }],
          metricValues: [{ value: "1.234" }, { value: "1" }, { value: "12" }],
        },
      ],
      rowCount: 1,
    };
    await runAdSpendIngest(db.store, fakeGa4(restated).client, { today: TODAY, now: LATER });
    expect(db.rows().filter((r) => r.spend_date === "2026-12-03").map((r) => [r.campaign_id, r.cost])).toEqual([
      ["21012345678", 1.23],
    ]);
    expect(withoutFetchedAt(db.rows().filter((r) => r.spend_date < "2026-12-03"))).toEqual(EXPECTED.slice(0, 3));
  });

  it("keeps every row when an earlier run's write lands between a later run's write and its clean-up", async () => {
    const db = fakeDb();
    db.afterNextUpsert(() => runAdSpendIngest(db.store, fakeGa4(fixture).client, { today: TODAY, now: NOW }));
    await runAdSpendIngest(db.store, fakeGa4(fixture).client, { today: TODAY, now: LATER });
    expect(withoutFetchedAt(db.rows())).toEqual(EXPECTED);
  });

  it("writes nothing and says why when the GA4 property is not on Singapore time", async () => {
    const db = fakeDb();
    const elsewhere = { ...fixture, metadata: { currencyCode: "SGD", timeZone: "America/Los_Angeles" } };
    await expect(runAdSpendIngest(db.store, fakeGa4(elsewhere).client, { today: TODAY, now: NOW })).resolves.toEqual({
      ok: false,
      error: "GA4 property time zone is America/Los_Angeles; set it to Asia/Singapore",
    });
    const unreported = { ...fixture, metadata: { currencyCode: "SGD" } };
    await expect(runAdSpendIngest(db.store, fakeGa4(unreported).client, { today: TODAY, now: NOW })).resolves.toEqual({
      ok: false,
      error: "GA4 property time zone is not reported; set it to Asia/Singapore",
    });
    expect(db.writes).toEqual([]);
    expect(db.rows()).toEqual([]);
  });

  it("with no rows and no currency (Ads not linked yet), succeeds with 0 rows and touches nothing stored", async () => {
    const db = fakeDb();
    await runAdSpendIngest(db.store, fakeGa4(fixture).client, { today: TODAY, now: NOW });
    const before = db.rows();
    db.writes.length = 0;
    const empty: Ga4Report = { dimensionHeaders: fixture.dimensionHeaders, metricHeaders: fixture.metricHeaders, rowCount: 0 };
    await expect(runAdSpendIngest(db.store, fakeGa4(empty).client, { today: TODAY, now: LATER })).resolves.toMatchObject({
      ok: true,
      rows: 0,
    });
    await expect(runAdSpendIngest(db.store, fakeGa4({}).client, { today: TODAY, now: LATER })).resolves.toMatchObject({
      ok: true,
      rows: 0,
    });
    expect(db.writes).toEqual([]);
    expect(db.rows()).toEqual(before);
  });
});

type Call = { method: string; args: unknown[] };

function recordingAdmin(result: { data?: unknown; error?: { message: string } | null } = {}) {
  const calls: Call[] = [];
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "not", "order", "limit", "delete"]) {
    builder[method] = (...args: unknown[]) => {
      calls.push({ method, args });
      return builder;
    };
  }
  const done = { data: result.data ?? null, error: result.error ?? null };
  builder.maybeSingle = async () => done;
  builder.upsert = async (...args: unknown[]) => {
    calls.push({ method: "upsert", args });
    return done;
  };
  builder.then = (resolve: (v: unknown) => void) => resolve(done);
  const admin = {
    from: (table: string) => {
      calls.push({ method: "from", args: [table] });
      return builder;
    },
  } as unknown as SupabaseClient;
  return { admin, calls };
}

const stored = (spend_date: string, campaign_id: string): AdSpendRow => ({
  platform: "google",
  spend_date,
  campaign_id,
  campaign_name: campaign_id,
  cost: 1,
  currency: "SGD",
  clicks: 1,
  impressions: 1,
  fetched_at: NOW,
});

describe("createSupabaseAdSpendStore", () => {
  it("upserts on the migration's primary key", async () => {
    const pk = /primary key \(([^)]+)\)/.exec(migration)?.[1]?.split(",").map((c) => c.trim());
    expect(pk).toEqual([...AD_SPEND_KEY]);
    const { admin, calls } = recordingAdmin();
    await createSupabaseAdSpendStore(admin).upsert(parseAdSpendReport(fixture, NOW));
    expect(calls).toContainEqual({ method: "from", args: ["ad_spend_daily"] });
    const upsert = calls.find((c) => c.method === "upsert");
    expect(upsert?.args[1]).toEqual({ onConflict: "platform,spend_date,campaign_id" });
    expect(upsert?.args[0]).toHaveLength(4);
  });

  it("removes, per day this run wrote, only the campaign ids it did not write, whatever their fetched_at", async () => {
    const db = fakeDb();
    db.seed([
      stored("2026-12-01", "111"),
      stored("2026-12-01", "(not set)"),
      stored("2026-12-01", 'odd "id", (x)'),
      stored("2026-12-01", "999"),
      { ...stored("2026-12-01", "888"), fetched_at: LATER },
      stored("2026-12-02", "999"),
    ]);
    await db.store.removeStale("google", []);
    expect(db.writes).toEqual([]);
    await db.store.removeStale("google", [
      { spend_date: "2026-12-01", campaign_id: "111" },
      { spend_date: "2026-12-01", campaign_id: "(not set)" },
      { spend_date: "2026-12-01", campaign_id: 'odd "id", (x)' },
    ]);
    expect(db.rows().map((r) => `${r.spend_date} ${r.campaign_id}`)).toEqual([
      "2026-12-01 (not set)",
      "2026-12-01 111",
      '2026-12-01 odd "id", (x)',
      "2026-12-02 999",
    ]);
  });

  it("throws a write error instead of reporting success", async () => {
    const { admin } = recordingAdmin({ error: { message: "permission denied" } });
    await expect(createSupabaseAdSpendStore(admin).upsert(parseAdSpendReport(fixture, NOW))).rejects.toThrow(
      /ad_spend_daily upsert: permission denied/,
    );
    await expect(
      createSupabaseAdSpendStore(admin).removeStale("google", [{ spend_date: "2026-12-01", campaign_id: "1" }]),
    ).rejects.toThrow(/ad_spend_daily remove stale: permission denied/);
  });
});

describe("the ad_spend_daily migration", () => {
  it("has every column the ingest writes, and no other", () => {
    const block = /create table if not exists ad_spend_daily\s*\(([\s\S]*?)\n\);/.exec(migration)?.[1] ?? "";
    const columns = [...block.matchAll(/^\s+([a-z_]+)\s+(?!key\b)[a-z]/gm)].map((m) => m[1]).sort();
    expect(columns).toEqual(Object.keys(parseAdSpendReport(fixture, NOW)[0]!).sort());
    expect(block).toMatch(/cost numeric\(12,2\) not null/);
    expect(block).toMatch(/spend_date date not null/);
  });

  it("is server-only: RLS on, the policy scoped to service_role, client roles revoked", () => {
    expect(migration).toMatch(/alter table ad_spend_daily enable row level security;/);
    const policies = [...migration.matchAll(/create policy[\s\S]*?;/g)].map((m) => m[0]);
    expect(policies).toHaveLength(1);
    expect(policies[0]).toMatch(/on ad_spend_daily for all to service_role using \(true\) with check \(true\)/);
    expect(migration).toMatch(/revoke all on public\.ad_spend_daily from anon, authenticated;/);
    expect(migration).not.toMatch(/\bgrant\b/);
  });
});

describe("runAdSpendIngestFromEnv when not configured", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const untouchable = new Proxy({} as SupabaseClient, {
    get() {
      throw new Error("the database was touched");
    },
  });

  it.each([
    ["no GA4 property", { GA4_PROPERTY_ID: "", GOOGLE_SERVICE_ACCOUNT_EMAIL: "sa@x.iam", GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: "k" }],
    ["no service account key", { GA4_PROPERTY_ID: "123456789", GOOGLE_SERVICE_ACCOUNT_EMAIL: "sa@x.iam", GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: "" }],
    ["no service account email", { GA4_PROPERTY_ID: "123456789", GOOGLE_SERVICE_ACCOUNT_EMAIL: " ", GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: "k" }],
  ])("with %s, makes no network call and skips", async (_label, env) => {
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    const fetched: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      fetched.push(String(input));
      throw new Error("no network in tests");
    });
    await expect(runAdSpendIngestFromEnv(untouchable)).resolves.toEqual({ ok: true, skipped: "not configured" });
    expect(fetched).toEqual([]);
  });
});
