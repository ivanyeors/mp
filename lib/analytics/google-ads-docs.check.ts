import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

const adrPath = "docs/adr/0062-google-ads-spend-and-conversions.md";
const guidePath = "docs/google-ads-setup.md";
const adr = read(adrPath);
const adrIndex = read("docs/adr/README.md");
const guide = read(guidePath);
const ctx = read("CONTEXT.md");
const envExample = read(".env.example");

function section(doc: string, heading: string): string {
  const start = doc.indexOf(`\n## ${heading}\n`);
  assert.ok(start !== -1, `"## ${heading}" exists`);
  const end = doc.indexOf("\n## ", start + 1);
  return doc.slice(start, end === -1 ? undefined : end);
}

const decision = section(adr, "Decision");
const options = section(adr, "Considered options");
section(adr, "Consequences");
assert.match(adrIndex, /\[0062\]\(0062-google-ads-spend-and-conversions\.md\)/, "ADR index lists 0062");

assert.match(decision, /GA4 Data API/, "ADR: spend is read through the GA4 Data API");
assert.match(decision, /Data Manager API/, "ADR: conversions go through the Data Manager API");
assert.match(decision, /utm_campaign=\{campaignid\}/, "ADR: campaigns match by id through the Final URL suffix");
assert.match(decision, /Visit that paid/, "ADR: attribution is the Visit that paid");
assert.match(decision, /never the Orders figure/, "ADR: Google's conversion columns are never the Orders figure");
assert.match(decision, /SHA-256/, "ADR: email goes hashed");
assert.match(decision, /never leaves the server/, "ADR: readable email never leaves the server");
assert.match(decision, /90 days/, "ADR: cross-device lookback is 90 days");
assert.match(decision, /secondary/, "ADR: the GA4 purchase import is secondary");
assert.match(decision, /Refunds are not sent back/, "ADR: refunds are not sent back in v1");
assert.match(decision, /No new cron/, "ADR: no new cron");
assert.match(decision, /transaction\s+id is the Order number/, "ADR: transaction id is the Order number");
assert.match(decision, /Value is the Order total in SGD/, "ADR: value is the Order total in SGD");
assert.match(decision, /time is `paid_at`/, "ADR: time is paid_at, not created_at");

for (const [rejected, mustSay] of [
  ["Google Ads API", /developer token/],
  ["BigQuery Data Transfer", /billed BigQuery project/],
  ["Google's own conversion columns", /modelled/],
  ["Click ids alone", /owner \(2026-12-06\)/],
  ["A third cron", /cron limit/],
] as const) {
  const at = options.indexOf(`**${rejected}`);
  assert.ok(at !== -1, `ADR considers and rejects: ${rejected}`);
  const body = options.slice(at).split(/\n- \*\*/)[0];
  assert.match(body, /Rejected/, `ADR: ${rejected} is rejected`);
  assert.match(body, mustSay, `ADR: ${rejected} gives its reason`);
}

const marketing = section(ctx, "Marketing");
const TERMS: Array<[string, RegExp[]]> = [
  ["**Ad spend**", [/as the platform reported it/, /Never estimated/, /never converted/]],
  ["**Google Ads Order**", [/`gclid`, `gbraid` or `wbraid`/, /\*\*Visit\*\* that paid/, /\*First visit\*/, /Campaign not tagged/]],
  ["**Return on ad spend**", [/Revenue of the period's \*\*Google Ads Orders\*\* ÷ the same period's \*\*Ad spend\*\*/, /"—"/]],
  ["**Margin after ad spend**", [/Gross margin of the period's \*\*Google Ads Orders\*\*/, /− the same period's \*\*Ad spend\*\*/, /can see cost/]],
  ["**Conversion upload**", [/Data Manager API/, /SHA-256/, /never leaves the server/, /90 days/, /Refunds are not sent back/]],
];
for (const [term, mustSay] of TERMS) {
  const at = marketing.indexOf(`\n${term}:\n`);
  assert.ok(at !== -1, `${term} is defined inside ## Marketing`);
  const body = marketing.slice(at + term.length + 3).split(/\n\n/)[0];
  for (const re of mustSay) assert.match(body, re, `${term} says ${re}`);
  assert.match(body, /^_Avoid_: /m, `${term} has an _Avoid_ line`);
}
const roasAvoid = marketing.slice(marketing.indexOf("\n**Return on ad spend**:\n")).split(/\n\n/)[0];
assert.match(roasAvoid, /_Avoid_: ROAS from Google's conversion columns/, "ROAS warns off Google's conversion columns");

const entrySource = ctx.slice(ctx.indexOf("\n**Entry source**:\n")).split(/\n\n/)[0];
assert.match(entrySource, /\*\*Google Ads Order\*\*/, "Entry source points to Google Ads Order");

const SUFFIX = "utm_source=google&utm_medium=cpc&utm_campaign={campaignid}";
assert.ok(guide.includes(SUFFIX), "guide gives the exact Final URL suffix");
const steps = [...guide.matchAll(/^## (\d+)\. /gm)].map((m) => Number(m[1]));
assert.deepEqual(steps, [1, 2, 3, 4, 5, 6, 7], "guide has numbered steps 1 to 7");
for (const [what, re] of [
  ["GA4 Google Ads link", /Product links\*\* → \*\*Google Ads links/],
  ["auto-tagging kept on", /auto-tagging \*\*on\*\*/],
  ["service account as Viewer", /\*\*Viewer\*\*/],
  ["category Purchase", /\*\*Purchase\*\*/],
  ["different values", /Use different values for each conversion/],
  ["count Every", /\*\*Count\*\*: \*\*Every\*\*/],
  ["primary action", /\*\*Primary action\*\*/],
  ["GA4 purchase import secondary", /\*\*Secondary action\*\*/],
  ["enhanced conversions on", /Turn on enhanced conversions/],
  ["customer data terms", /customer data terms/],
  ["Data Manager API enabled", /Enable the \*\*Data Manager API\*\*/],
  ["Standard access", /\*\*Standard\*\* access/],
  ["last synced line", /\*\*Last synced\*\*/],
  ["last upload line", /\*\*Last upload\*\*/],
] as const) {
  assert.match(guide, re, `guide covers: ${what}`);
}
for (const page of [
  "support.google.com/analytics/answer/9379420",
  "support.google.com/google-ads/answer/9054021",
  "support.google.com/analytics/answer/9305788",
  "support.google.com/google-ads/answer/16884284",
  "developers.google.com/data-manager/api/devguides/quickstart/set-up-access",
  "developers.google.com/google-ads/api/docs/oauth/service-accounts#account_access_setup",
]) {
  assert.ok(guide.includes(`https://${page}`), `guide links Google's page ${page}`);
}
for (const [, url] of guide.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)) {
  const host = new URL(url).hostname;
  assert.ok(
    /(^|\.)google\.com$/.test(host) || host === "www.mpillow.com",
    `guide links only Google's own pages (or our policy): ${url}`,
  );
}

const PLATFORM_VARS = new Set(["NODE_ENV", "CI", "VERCEL", "VERCEL_ENV", "VERCEL_URL"]);
const SLICE_CODE = [
  "lib/google/analytics-data.ts",
  "lib/google/data-manager.ts",
  "lib/analytics/ad-spend",
  "lib/analytics/ad-conversions",
];
function codeFiles(rel: string): string[] {
  const abs = join(root, rel);
  if (!existsSync(abs)) return [];
  if (rel.endsWith(".ts")) return [rel];
  return readdirSync(abs, { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f) && !/\.(test|check)\.tsx?$/.test(f) && !f.includes("__tests__"))
    .map((f) => `${rel}/${f}`);
}
const envVars = new Set([
  "GA4_PROPERTY_ID",
  "GOOGLE_ADS_CUSTOMER_ID",
  "GOOGLE_ADS_CONVERSION_ACTION_ID",
  "GOOGLE_SERVICE_ACCOUNT_EMAIL",
  "GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY",
]);
const scanned = SLICE_CODE.flatMap(codeFiles);
for (const file of scanned) {
  const src = read(file);
  for (const m of src.matchAll(/process\.env(?:\.([A-Z][A-Z0-9_]*)|\[\s*["']([A-Z][A-Z0-9_]*)["']\s*\])|\benv\(\s*["']([A-Z][A-Z0-9_]*)["']\s*\)/g)) {
    const name = m[1] ?? m[2] ?? m[3];
    if (name && !PLATFORM_VARS.has(name)) envVars.add(name);
  }
}
for (const name of envVars) {
  assert.match(envExample, new RegExp(`^#?\\s*${name}=`, "m"), `.env.example lists ${name}`);
  assert.ok(guide.includes(`\`${name}\``), `${guidePath} names ${name}`);
}

console.log(
  `google-ads docs check ok (ADR 0062, ${TERMS.length} glossary terms, guide steps 1-7, ` +
    `${envVars.size} env vars; ${scanned.length} slice code files scanned)`,
);
