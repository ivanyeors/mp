import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseDomainRatings } from "@/lib/seo-metrics/ahrefs-dr";
import { toBacklinkRows, type CrawlIssueRow, type KeywordMetricRow } from "@/lib/seo-metrics/ingest-bing";
import { runSiteAudit, type FailedAudit, type SiteAuditRow } from "@/lib/seo-metrics/site-audit";
import { toPageSpeedRow } from "@/lib/seo-metrics/pagespeed";
import { parseReport } from "@/lib/seo-metrics/csv-import";
import { referralBacklinks, type ReferralVisit } from "@/lib/seo-metrics/ingest-referrals";
import { validateCompetitor } from "@/lib/seo-metrics/authority";
import type { SourceRun } from "@/lib/seo-metrics/source-runs";

const migration = readFileSync(
  new URL("../../../supabase/migrations/20261204100000_seo_free_sources.sql", import.meta.url),
  "utf8",
).replace(/--.*$/gm, "");

function columnsOf(table: string): string[] {
  const block = new RegExp(String.raw`create table if not exists ${table}\s*\(([\s\S]*?)\n\);`).exec(migration)?.[1];
  if (!block) throw new Error(`no create table for ${table}`);
  return [...block.matchAll(/^\s+([a-z_]+)\s+(?!key\b)[a-z]/gm)].map((m) => m[1]!);
}

const NOW = "2026-12-07T02:00:00.000Z";

async function siteAuditRows(): Promise<{ ok: SiteAuditRow; failed: FailedAudit }> {
  const written: Record<string, SiteAuditRow | FailedAudit> = {};
  await runSiteAudit(
    {
      existing: async () => [],
      upsert: async (rows) => rows.forEach((r) => (written[r.url] = r)),
      recordFailures: async (rows) => rows.forEach((r) => (written[r.url] = r)),
      setInSitemap: async () => {},
    },
    {
      targets: [
        { url: "https://www.mpillow.com/en-sg", languages: {} },
        { url: "https://www.mpillow.com/en-sg/down", languages: {} },
      ],
      now: NOW,
      disallowed: () => false,
      fetchImpl: (async (url: string) => {
        if (url.endsWith("/down")) throw new Error("down");
        return new Response("<title>t</title>", { status: 200 });
      }) as unknown as typeof fetch,
    },
  );
  return {
    ok: written["https://www.mpillow.com/en-sg"] as SiteAuditRow,
    failed: written["https://www.mpillow.com/en-sg/down"] as FailedAudit,
  };
}

const referral: ReferralVisit = {
  started_at: NOW,
  referrer_host: "a.sg",
  entry_source: "a.sg",
  entry_medium: null,
  landing_path: "/en-sg",
};
const gscLinks = parseReport("Linking page,Last crawled\nhttps://a.sg/x,2026-12-01\n", { importDate: "2026-12-07" });
const competitor = validateCompetitor({ domain: "rival.sg", label: "Rival" }, []);

describe("every column the free-source jobs write exists in the migration", () => {
  it("matches each table", async () => {
    expect([gscLinks.ok, competitor.ok]).toEqual([true, true]);
    const { ok, failed } = await siteAuditRows();
    const written: [string, object][] = [
      ["seo_source_runs", { source: "bing", ran_at: NOW, ok_at: NOW, note: null } satisfies SourceRun],
      ["seo_authority_snapshots", parseDomainRatings({ domain_rating: { targets: [{ target: "mpillow.com", domain_rating: 1 }] } }, "2026-12-07")[0]!],
      ["seo_backlinks", toBacklinkRows([{ source: "https://a.sg/x", target: "https://www.mpillow.com/", anchor: "" }], new Map(), "2026-12-07")[0]!],
      ["seo_backlinks", referralBacklinks([referral], "https://www.mpillow.com")[0]!],
      ["seo_backlinks", gscLinks.ok ? gscLinks.backlinks![0]! : {}],
      ["seo_competitors", competitor.ok ? { ...competitor.value, active: true } : {}],
      ["seo_bing_crawl_issues", { seen_on: "2026-12-07", url: "u", http_code: 404, issues: [], in_links: 1 } satisfies CrawlIssueRow],
      [
        "seo_keyword_metrics",
        { date: "2026-12-07", keyword: "k", source: "bing", country: "sg", language: "en-SG", impressions: 1, broad_impressions: 1 } satisfies KeywordMetricRow,
      ],
      ["seo_site_audits", ok],
      ["seo_site_audits", failed],
      ["seo_page_speed", toPageSpeedRow({}, "https://www.mpillow.com/en-sg", "2026-12-07")],
    ];
    for (const [table, row] of written) {
      expect({ table, missing: Object.keys(row).filter((k) => !columnsOf(table).includes(k)) }).toEqual({ table, missing: [] });
    }
    expect(columnsOf("seo_competitors")).toContain("active");
  });
});
