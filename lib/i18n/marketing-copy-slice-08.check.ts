import assert from "node:assert/strict";

import { findClaims, namesMedicalCondition } from "@/lib/claims";
import { assertMarketingCopySafe } from "@/lib/i18n/assert-marketing-copy-safe";
import { enUS } from "@/lib/i18n/messages/en-US";
import { zhCN } from "@/lib/i18n/messages/zh-CN";
import { PAGE_FAQ_DEFAULTS } from "@/lib/page-faq/defaults";

function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  return value && typeof value === "object" ? Object.values(value).flatMap(strings) : [];
}

const faq = PAGE_FAQ_DEFAULTS.find((d) => d.surfaceKey === "home-fitting");
assert.ok(faq, "the home fitting FAQ has defaults");
assert.equal(faq.items.length, 8);

const copy = {
  "en-US": [enUS.home.homeFitting, enUS.slides.homeFitting, faq.items.map((i) => i.content["en-US"])].flatMap(strings),
  "zh-CN": [zhCN.home.homeFitting, zhCN.slides.homeFitting, faq.items.map((i) => i.content["zh-CN"])].flatMap(strings),
};
assert.equal(copy["en-US"].length, copy["zh-CN"].length, "both languages hold the same copy");

for (const [locale, texts] of Object.entries(copy)) {
  assertMarketingCopySafe([{ label: `homeFitting ${locale}`, text: texts.join(" ") }]);
  for (const text of texts) {
    assert.deepEqual(findClaims(text), [], text);
    assert.equal(namesMedicalCondition(text), false, text);
    assert.doesNotMatch(text, /\$\d/, `prices come from Costings: ${text}`);
    assert.doesNotMatch(text, /\bfirst\b|首家|首个|第一/i, `no "first" claim: ${text}`);
  }
}

for (const text of copy["zh-CN"]) {
  assert.match(text, /[\u4e00-\u9fff]/, `not translated: ${text}`);
}

console.log("marketing-copy-slice-08.check.ts: ok");
