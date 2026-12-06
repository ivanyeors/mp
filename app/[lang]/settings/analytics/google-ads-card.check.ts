import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  CAMPAIGN_NOT_TAGGED,
  buildGoogleAdsReport,
  googleAdsReportWithoutCost,
  type GoogleAdsResponse,
} from "@/lib/analytics/google-ads-report";
import { GOOGLE_ADS_GUIDE_PATH } from "@/lib/admin-docs/google-ads";
import { GoogleAdsView } from "./GoogleAdsView";

const dir = dirname(fileURLToPath(import.meta.url));
const CHART = "data-google-ads-chart";

const GUIDE_HREF = `/en-sg${GOOGLE_ADS_GUIDE_PATH}`;

function render(data: GoogleAdsResponse, opts: { canSeeCost?: boolean; lastUploadLine?: string; setupGuideHref?: string | null } = {}): string {
  return renderToStaticMarkup(
    createElement(GoogleAdsView, {
      data,
      canSeeCost: opts.canSeeCost ?? true,
      attribution: "last",
      onAttributionChange: () => {},
      renderChart: (days) => createElement("div", { [CHART]: String(days.length) }),
      setupGuideHref: opts.setupGuideHref,
      lastUploadLine: opts.lastUploadLine,
    }),
  );
}

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/\s+/g, " ");

const PERIOD = { from: "2026-10-01", to: "2026-10-31" };
const SYNCED = "2026-11-05T06:00:00.000Z";

function report(currency = "SGD", spend = true) {
  const sold = (soldAt: string, productRevenue: number, cost: number | null) => ({
    soldAt,
    productRevenue,
    lines: [{ group: "part" as const, key: "k", label: "Line", units: 1, gross: productRevenue, cost }],
  });
  return buildGoogleAdsReport({
    ...PERIOD,
    today: "2026-11-15",
    attribution: "last",
    spend: spend
      ? [
          { spend_date: "2026-10-10", campaign_id: "111", campaign_name: "Pillows SG", cost: 40, currency, clicks: 12 },
          { spend_date: "2026-10-11", campaign_id: "222", campaign_name: "Bolsters", cost: 12.5, currency, clicks: 4 },
        ]
      : [],
    sales: new Map([
      ["a", sold("2026-10-10T04:00:00.000Z", 100, 30)],
      ["b", sold("2026-10-12T04:00:00.000Z", 80, null)],
    ]),
    visits: [
      { id: "va", visitor_id: "pa", converted_order_id: "a", entry_click_id_kind: "gclid", entry_campaign: "111" },
      { id: "vb", visitor_id: "pb", converted_order_id: "b", entry_click_id_kind: "gbraid", entry_campaign: null },
    ],
  });
}

const notConfigured = render({ ok: true, state: "not_configured" }, { setupGuideHref: GUIDE_HREF });
assert.match(notConfigured, /Google Ads/);
assert.match(text(notConfigured), /Google Ads is not connected yet\. The owner sets it up once, following the Google Ads setup guide in Documentation\./);
assert.ok(notConfigured.includes(`href="${GUIDE_HREF}"`), "not configured links to the in-app setup guide");
assert.equal(GOOGLE_ADS_GUIDE_PATH, "/settings/docs/google-ads");
const hrefs = (html: string) => [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
const external = (href: string) => /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(href) || /github\.com/i.test(href);
assert.deepEqual(hrefs(notConfigured), [GUIDE_HREF], "the only link is the in-app guide");
assert.deepEqual(hrefs('<a href="https://github.com/ivanyeors/mp/blob/main/docs/google-ads-setup.md">x</a><a href="//cdn.example">y</a>').map(external), [true, true]);
assert.equal(external(GUIDE_HREF), false);
for (const href of hrefs(notConfigured)) assert.equal(external(href), false, `external link ${href}`);
assert.equal(notConfigured.includes(CHART), false, "not configured draws no chart");
assert.doesNotMatch(notConfigured, /By campaign|Last synced|Return on ad spend/);
const notConfiguredNoDocs = render({ ok: true, state: "not_configured" }, { setupGuideHref: null });
assert.match(text(notConfiguredNoDocs), /The owner sets it up once, following the Google Ads setup guide in Documentation\./);
assert.doesNotMatch(notConfiguredNoDocs, /<a /, "no link for Staff without Documentation");

const mixed = render({ ok: true, state: "mixed_currency", currencies: ["SGD", "USD"], lastSyncedAt: SYNCED });
assert.match(text(mixed), /more than one currency \(SGD, USD\), so it cannot be added up/);
assert.match(text(mixed), /Last synced 5 Nov 2026/);
assert.equal(mixed.includes(CHART), false, "mixed currencies draw no chart");
assert.doesNotMatch(mixed, /By campaign/);

const noSpend = render({ ok: true, state: "no_spend", canSeeCost: true, lastSyncedAt: SYNCED, report: report("SGD", false) });
assert.match(text(noSpend), /No Google Ads spend recorded between 1 Oct 2026 and 31 Oct 2026/);
assert.match(text(noSpend), /Last synced 5 Nov 2026/);
assert.equal(noSpend.includes(CHART), false, "no spend draws no chart");
assert.doesNotMatch(noSpend, /By campaign|not connected/);

const neverSynced = render({ ok: true, state: "no_spend", canSeeCost: true, lastSyncedAt: null, report: report("SGD", false) });
assert.match(text(neverSynced), /Not synced yet/);

const spend = render({ ok: true, state: "spend", canSeeCost: true, lastSyncedAt: SYNCED, report: report() }, { lastUploadLine: "Last upload 5 Nov 2026: 2 sent" });
const spendText = text(spend);
assert.ok(spend.includes(`${CHART}="31"`), "spend draws the chart over every day of the period");
for (const shown of ["Ad spend", "Clicks", "Google Ads Orders", "Revenue", "Return on ad spend", "Cost per Order", "By campaign", "Visit that paid", "First visit"]) {
  assert.ok(spendText.includes(shown), `spend shows ${shown}`);
}
assert.match(spendText, /\$53/);
assert.match(spendText, /Margin after ad spend/);
assert.match(spendText, /\$80 of revenue has no cost and is left out/);
assert.match(spendText, /Last synced 5 Nov 2026/);
assert.match(spendText, /Last upload 5 Nov 2026: 2 sent/);
assert.doesNotMatch(spendText, /NaN|Infinity/);
const rows = [...spend.matchAll(/<tr><td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => text(m[1]).trim());
const campaignRows = rows.filter((r) => ["Pillows SG", "Bolsters", CAMPAIGN_NOT_TAGGED].includes(r));
assert.deepEqual(campaignRows, ["Pillows SG", "Bolsters", CAMPAIGN_NOT_TAGGED], "Campaign not tagged is the last row");
assert.match(spendText, /Bolsters \$13 4 0 \$0 0\.00×/);
assert.match(spendText, new RegExp(`${CAMPAIGN_NOT_TAGGED} — — 1 \\$80 — —`));

const costHidden = render({ ok: true, state: "spend", canSeeCost: false, lastSyncedAt: SYNCED, report: googleAdsReportWithoutCost(report()) }, { canSeeCost: false });
assert.doesNotMatch(text(costHidden), /Margin after ad spend|has no cost/);
assert.ok(costHidden.includes(CHART));
const costPropHidden = render({ ok: true, state: "spend", canSeeCost: true, lastSyncedAt: SYNCED, report: report() }, { canSeeCost: false });
assert.doesNotMatch(text(costPropHidden), /Margin after ad spend/);

const usd = render({ ok: true, state: "spend", canSeeCost: true, lastSyncedAt: SYNCED, report: report("USD") });
const usdText = text(usd);
assert.match(usdText, /USD 52\.50/);
assert.match(usdText, /In USD, as Google reports it\. Not converted to SGD\./);
assert.equal(usd.includes(CHART), false, "spend in another currency is not drawn against SGD revenue");
assert.match(usdText, /not drawn on one scale/);

const client = readFileSync(join(dir, "GoogleAdsCard.tsx"), "utf8");
assert.match(client, /useKeyedLoad\(/);
assert.doesNotMatch(client, /useEffect/);
assert.match(client, /getGoogleAdsReport\(\{ from, to, attribution \}\)/);
const actions = readFileSync(join(dir, "google-ads-actions.ts"), "utf8");
assert.match(actions, /^"use server";/);
assert.match(actions, /const ctx = await assertAdmin\("analytics"\);/);
assert.match(actions, /hasPermission\(ctx, "costings"\)/);
assert.match(actions, /googleAdsReportWithoutCost/);

console.log("google-ads-card.check.ts: ok");
