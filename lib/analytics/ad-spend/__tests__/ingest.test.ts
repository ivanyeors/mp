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
  type AdSpendStore,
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

function memoryStore() {
  const table = new Map<string, AdSpendRow>();
  const keyOf = (r: AdSpendRow) => AD_SPEND_KEY.map((k) => r[k]).join("|");
  const store: AdSpendStore = {
    async latestDate(platform) {
      return [...table.values()].filter((r) => r.platform === platform).map((r) => r.spend_date).sort().at(-1) ?? null;
    },
    async upsert(rows) {
      const keys = rows.map(keyOf);
      if (new Set(keys).size !== keys.length) {
        throw new Error("ON CONFLICT DO UPDATE command cannot affect row a second time");
      }
      for (const r of rows) table.set(keyOf(r), { ...r });
    },
    async removeStale(platform, dates, fetchedBefore) {
      for (const [k, r] of table) {
        if (r.platform === platform && dates.includes(r.spend_date) && r.fetched_at < fetchedBefore) table.delete(k);
      }
    },
  };
  const rows = () => [...table.values()].sort((a, b) => keyOf(a).localeCompare(keyOf(b)));
  return { store, rows };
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

describe("runAdSpendIngest", () => {
  it("asks GA4 for the verified Google Ads cost fields over the planned window", async () => {
    const { store } = memoryStore();
    const { client, queries } = fakeGa4(fixture);
    await runAdSpendIngest(store, client, { today: "2026-12-06", now: NOW });
    await runAdSpendIngest(store, client, { today: "2026-12-06", now: LATER });
    expect(queries).toEqual([
      { startDate: "2026-09-08", endDate: "2026-12-06", dimensions: AD_SPEND_DIMENSIONS, metrics: AD_SPEND_METRICS },
      { startDate: "2026-11-27", endDate: "2026-12-06", dimensions: AD_SPEND_DIMENSIONS, metrics: AD_SPEND_METRICS },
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
    const { store, rows } = memoryStore();
    const { client } = fakeGa4(fixture);
    const first = await runAdSpendIngest(store, client, { today: "2026-12-06", now: NOW });
    const once = withoutFetchedAt(rows());
    const second = await runAdSpendIngest(store, client, { today: "2026-12-06", now: LATER });
    expect(withoutFetchedAt(rows())).toEqual(once);
    expect(once).toHaveLength(4);
    expect(rows().every((r) => r.fetched_at === LATER)).toBe(true);
    expect(first).toMatchObject({ ok: true, rows: 4, currency: "SGD", timeZone: "Asia/Singapore" });
    expect(second).toMatchObject({ ok: true, rows: 4 });
  });

  it("replaces a restated day's rows and leaves a day GA4 did not return alone", async () => {
    const { store, rows } = memoryStore();
    await runAdSpendIngest(store, fakeGa4(fixture).client, { today: "2026-12-06", now: NOW });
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
    await runAdSpendIngest(store, fakeGa4(restated).client, { today: "2026-12-06", now: LATER });
    expect(rows().filter((r) => r.spend_date === "2026-12-03").map((r) => [r.campaign_id, r.cost])).toEqual([
      ["21012345678", 1.23],
    ]);
    expect(rows().filter((r) => r.spend_date < "2026-12-03")).toHaveLength(3);
  });
});

type Call = { method: string; args: unknown[] };

function recordingAdmin(result: { data?: unknown; error?: { message: string } | null } = {}) {
  const calls: Call[] = [];
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "lt", "order", "limit", "delete"]) {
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

  it("removes only rows of the returned days that this run did not write", async () => {
    const { admin, calls } = recordingAdmin();
    const store = createSupabaseAdSpendStore(admin);
    await store.removeStale("google", [], NOW);
    expect(calls).toEqual([]);
    await store.removeStale("google", ["2026-12-01"], NOW);
    expect(calls.map((c) => [c.method, ...c.args])).toEqual([
      ["from", "ad_spend_daily"],
      ["delete"],
      ["eq", "platform", "google"],
      ["in", "spend_date", ["2026-12-01"]],
      ["lt", "fetched_at", NOW],
    ]);
  });

  it("throws a write error instead of reporting success", async () => {
    const { admin } = recordingAdmin({ error: { message: "permission denied" } });
    await expect(createSupabaseAdSpendStore(admin).upsert(parseAdSpendReport(fixture, NOW))).rejects.toThrow(
      /ad_spend_daily upsert: permission denied/,
    );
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
