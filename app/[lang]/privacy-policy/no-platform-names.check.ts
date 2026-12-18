import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const page = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "page.tsx"), "utf8");

const PLATFORM_NAMES = [
  "Stripe",
  "Supabase",
  "Shopify",
  "Vercel",
  "Resend",
  "Easyship",
  "Telegram",
  "Claude",
  "Google",
  "Meta",
  "Cloudflare",
  "Sentry",
];

for (const name of PLATFORM_NAMES) {
  assert.doesNotMatch(page, new RegExp(`\\b${name}\\b`), `the privacy policy names a platform we use: ${name}`);
}

assert.match(
  page,
  /An AI service provider \(Anthropic\) that writes the first replies in our website chat/,
  "Anthropic is the one platform the policy names, as the website chat's AI service provider (PRD chat-ai-replies slice 09)",
);

assert.match(page, /Payment processors, to process payments/);
assert.match(page, /Hosting, database, and authentication providers"/);

console.log("no-platform-names.check.ts: ok");
