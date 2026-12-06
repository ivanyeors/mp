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
import { GOOGLE_ADS_SETUP_GUIDE_URL, GoogleAdsView } from "./GoogleAdsView";

const dir = dirname(fileURLToPath(import.meta.url));
const CHART = "data-google-ads-chart";

function render(data: GoogleAdsResponse, opts: { canSeeCost?: boolean; lastUploadLine?: string } = {}): string {
  return renderToStaticMarkup(
    createElement(GoogleAdsView, {
      data,
      canSeeCost: opts.canSeeCost ?? true,
      attribution: "last",
      onAttributionChange: () => {},
      renderChart: (days) => createElement("div", { [CHART]: String(days.length) }),
      lastUploadLine: opts.lastUploadLine,
    }),
  );
}

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/\s+/g, " ");

const PERIOD = { from: "2026-10-01", to: "2026-10-31" };
const SYNCED = "2026-11-05T06:00:00.000Z";

function report(currency = "SGD", spend = true) {
  return buildGoogleAdsReport({
    ...PERIOD,
    attribution: "last",
    spend: spend
      ? [
          { spend_date: "2026-10-10", campaign_id: "111", campaign_name: "Pillows SG", cost: 40, currency, clicks: 12 },
          { spend_date: "2026-10-11", campaign_id: "222", campaign_name: "Bolsters", cost: 12.5, currency, clicks: 4 },
        ]
      : [],
    orders: [
      { id: "a", paid_at: "2026-10-10T04:00:00.000Z" },
      { id: "b", paid_at: "2026-10-12T04:00:00.000Z" },
    ],
    visits: [
      { id: "va", visitor_id: "pa", converted_order_id: "a", entry_click_id_kind: "gclid", entry_campaign: "111" },
      { id: "vb", visitor_id: "pb", converted_order_id: "b", entry_click_id_kind: "gbraid", entry_campaign: null },
    ],
    margins: new Map([
      ["a", { productRevenue: 100, lines: [{ gross: 100, cost: 30 }] }],
      ["b", { productRevenue: 80, lines: [{ gross: 80, cost: null }] }],
    ]),
  });
}

const notConfigured = render({ ok: true, state: "not_configured" });
assert.match(notConfigured, /Google Ads/);
assert.match(text(notConfigured), /Google Ads is not connected yet/);
assert.ok(notConfigured.includes(`href="${GOOGLE_ADS_SETUP_GUIDE_URL}"`), "not configured links to the setup guide");
assert.equal(notConfigured.includes(CHART), false, "not configured draws no chart");
assert.doesNotMatch(notConfigured, /By campaign|Last synced|Return on ad spend/);
assert.match(GOOGLE_ADS_SETUP_GUIDE_URL, /docs\/google-ads-setup\.md$/);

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
