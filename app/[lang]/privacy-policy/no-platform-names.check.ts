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

const SECTION_6_ANTHROPIC =
  "An AI service provider (Anthropic) that writes the first replies in our website chat and sorts chat questions by topic, as described in Section 4";

const ANTHROPIC_ALLOWED = [
  SECTION_6_ANTHROPIC,
  "To write them, we send our AI service provider, Anthropic, the text of your chat messages",
  "Anthropic processes this outside Singapore and does not use it to train its models.",
  "Anthropic deletes it within 30 days, unless its safety systems flag it, in which case it can be kept for up to two years.",
  "Before we store your chat messages or send them to Anthropic, we remove card numbers and NRIC or FIN numbers that we recognise in them.",
  "Our AI service provider, Anthropic, processes website chat messages outside Singapore under a data processing agreement that requires it to protect personal data to a standard comparable to Singapore's PDPA.",
];

assert.ok(
  page.includes(SECTION_6_ANTHROPIC),
  "section 6 no longer names Anthropic as the website chat's AI service provider (PRD chat-ai-replies slice 09): put the line back",
);

const outsideAllowed = ANTHROPIC_ALLOWED.reduce((text, sentence) => text.split(sentence).join(""), page);
const stray = outsideAllowed.match(/.{0,60}\bAnthropic\b.{0,60}/);
assert.ok(
  stray === null,
  `the privacy policy names Anthropic outside the sentences allowed for the website chat (sections 4, 6 and the gated section 9): ${stray?.[0]}`,
);

assert.match(page, /Payment processors, to process payments/);
assert.match(page, /Hosting, database, and authentication providers"/);

console.log("no-platform-names.check.ts: ok");
