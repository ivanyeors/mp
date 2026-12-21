import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));

const page = readFileSync(join(dir, "page.tsx"), "utf8");
const client = readFileSync(join(dir, "AnalyticsClient.tsx"), "utf8");
const sales = readFileSync(join(dir, "SalesTab.tsx"), "utf8");
const actions = readFileSync(join(dir, "actions.ts"), "utf8");
const tabs = readFileSync(join(dir, "tabs.ts"), "utf8");

assert.match(page, /requireAdminPage\("analytics"/);
assert.match(actions, /assertAdmin\("analytics"\)/);
assert.equal((actions.match(/assertAdmin\("analytics"\)/g) ?? []).length, 6);
assert.match(actions, /getProspectJourneyTransitions/);
assert.match(actions, /getProspectJourneyFlow/);
assert.match(actions, /getProspectJourneyNodeDetail/);
assert.match(actions, /expandPath/);
assert.match(actions, /loadPageTransitionsFromDb/);
assert.match(actions, /loadSalesReport/);

assert.match(tabs, /"sales", "stock", "customers", "retention", "traffic", "ai-chat"/);
assert.match(client, /<TabsContent value="retention"[\s\S]*?<RetentionTab customersHref=\{canSeeCustomers \? withLocale\("\/settings\/customers", locale\) : null\} \/>/);
assert.match(client, /\{tab === "retention" \? <p[^>]*>\{RETENTION_PERIOD_NOTE\}<\/p> : null\}/);
assert.match(client, /Six views, each for one question\./);
assert.match(page, /canSeeCustomers=\{hasPermission\(ctx, "customers"\)\}/);
const retentionActions = readFileSync(join(dir, "retention-actions.ts"), "utf8");
assert.match(retentionActions, /^"use server";/);
assert.match(retentionActions, /export async function getRetention\(\) \{\n  await assertAdmin\("analytics"\);/);
assert.doesNotMatch(retentionActions, /export type/);
const retention = readFileSync(join(dir, "RetentionTab.tsx"), "utf8");
assert.match(retention, /from "\.\/LifecycleChart"/);
assert.match(retention, /from "\.\/ReturningCustomersCard"/);
assert.doesNotMatch(retention, /list below/);
assert.match(client, /<TabsContent value="ai-chat"[\s\S]*?<AiChatTab from=\{period\.from\} to=\{period\.to\} \/>/);
const aiChatActions = readFileSync(join(dir, "ai-chat-actions.ts"), "utf8");
assert.match(aiChatActions, /export async function getAiChatFigures[\s\S]*?\{\n  await assertAdmin\("analytics"\);/);
assert.match(client, /<TabsContent value="sales"[\s\S]*?<SalesTab/);
assert.match(client, /<TabsContent value="stock"[\s\S]*?<StockTab/);
assert.match(client, /function StockTab[\s\S]*?Inventory movement[\s\S]*?<ProductConfigurationCard/);
assert.match(client, /function CustomersTab[\s\S]*?Results[\s\S]*?<DropOffReasonsCard/);
assert.match(
  client,
  /<TabsContent value="traffic"[\s\S]*?<SearchVisibilityCard canEdit=\{canEdit\} \/>\s*<GoogleAdsCard\s[^>]*canSeeCost=\{canSeeCost\}[^>]*\/>\s*<SearchHealthCard canEdit=\{canEdit\} \/>[\s\S]*?<ProspectJourney /,
);
assert.match(client, /setupGuideHref=\{canSeeDocs \? withLocale\(GOOGLE_ADS_GUIDE_PATH, locale\) : null\}/);
assert.match(page, /canSeeDocs=\{hasPermission\(ctx, "docs"\)\}/);
assert.match(page, /canEdit=\{hasPermission\(ctx, "analytics-edit"\)\}/);
const journey = readFileSync(join(dir, "ProspectJourney.tsx"), "utf8");
assert.match(journey, /useState<JourneyView>\("flow"\)/);
assert.match(journey, /<ProspectFlowCard/);
assert.match(journey, /<ProspectJourneyCard/);

assert.match(sales, /Cost coverage/);

const salesReport = readFileSync(join(dir, "../../../../lib/analytics/sales-report.ts"), "utf8");
for (const src of [client, sales, actions, salesReport]) {
  assert.doesNotMatch(src, /shopify/i);
  assert.doesNotMatch(src, /AnalyticsChannel/);
}
assert.match(salesReport, /from\("order_payments"\)/);
assert.match(salesReport, /occurred_at/);

for (const src of [client, sales]) {
  assert.doesNotMatch(src, /Inventory at cost/);
  assert.doesNotMatch(src, /Potential revenue \(MSRP\)/);
  assert.doesNotMatch(src, /Unrealized gross margin/);
  assert.doesNotMatch(src, /computeOnHandValueKpis/);
  assert.doesNotMatch(src, /supabaseClient/);
}
assert.doesNotMatch(client, /127\.0\.0\.1:7242/);
assert.doesNotMatch(actions, /shopifyList/);
assert.doesNotMatch(actions, /getMonthlyInventoryByCategory/);
assert.doesNotMatch(actions, /export type \{[^}]*TimelinePoint/);

for (const gone of [
  "PillowHeatmap.tsx",
  "MonthlyInventoryByCategoryVisx.tsx",
  "UnitMarginBySkuVisx.tsx",
  "MarginByCategoryVisx.tsx",
  "MarginByProductVisx.tsx",
]) {
  assert.equal(existsSync(join(dir, gone)), false, `${gone} should stay deleted`);
}

console.log("analytics-ui.check.ts: ok");
