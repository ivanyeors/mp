import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { findClaims, namesMedicalCondition } from "@/lib/claims";
import { enUS } from "@/lib/i18n/messages/en-US";
import { zhCN } from "@/lib/i18n/messages/zh-CN";

const MUST_FLAG = [
  "A cervical pillow that relieves neck pain.",
  "This can significantly reduce pain and discomfort.",
  "Leading to a more comfortable and pain-free sleep.",
  "Which promotes better breathing.",
  "Ideal sleeping posture for unrestricted airways.",
  "Clinically proven support.",
  "Doctor-recommended comfort.",
  "Corrects your posture overnight.",
  "Treats neck pain.",
  "颈椎枕（缓解颈部疼痛）",
  "让呼吸更顺畅。",
  "帮助俯睡时更易呼吸",
  "促进更顺畅的呼吸",
  "减轻不适，让你醒来更放松",
  "Mpillow 帮助改善颈肩不适",
  "无痛睡眠",
  "康复期间使用",
  "长期颈痛的骨科枕",
  "Treats chronic neck pain.",
  "Helps alleviate neck pain.",
  "Eases shoulder pain overnight.",
  "Features of our Premium neck & shoulder pain pillow",
  "Our pillow for cervical neck pain is designed to help.",
  "Clinically-proven design.",
  "Recommended by our physiotherapist.",
  "A posture corrector for sleep.",
  "30-day money-back promise.",
  "Free returns on every pillow.",
  "Not happy? Get a full refund.",
  "7天无理由退货",
];
const MUST_PASS = [
  "A supportive shape that keeps your neck comfortable all night.",
  "Health facts link to their sources.",
  "Keep your account secure.",
  "If pain lasts more than a few weeks, see a doctor.",
  "A little treat for tired parents.",
  "Your neck muscles take less strain overnight.",
  "认识与 Mpillow 合作的物理治疗中心。",
  "What's the best pillow for neck pain? How to choose one in Singapore",
  "Keeps your neck in the correct alignment.",
  "Treat yourself to better sleep.",
  "支撑垫填补颈部下方的空间，整夜减轻颈部肌肉的负担。",
  "承托稳定、姿势舒适，减少夜间翻身，睡得更安稳。",
  "Our no-refund policy and what we offer instead.",
  "The fee for a cancelled visit is refunded.",
];
for (const text of MUST_FLAG) assert.ok(findClaims(text).length > 0, `claims list misses: ${text}`);
for (const text of MUST_PASS) assert.deepEqual(findClaims(text), [], `claims list over-matches: ${text}`);
assert.ok(namesMedicalCondition("sleep apnea"));
assert.ok(namesMedicalCondition("头部与颈椎手术后"));
assert.ok(namesMedicalCondition("shoulder and cervical spine pain"));
assert.ok(namesMedicalCondition("颈部疼痛"));
assert.ok(!namesMedicalCondition("wake up with a stiff neck or shoulders"));
assert.ok(!namesMedicalCondition("have broad or narrow shoulders"));

function collectStrings(value: unknown, path: string, out: Array<[string, string]>) {
  if (typeof value === "string") out.push([path, value]);
  else if (Array.isArray(value)) value.forEach((item, i) => collectStrings(item, `${path}[${i}]`, out));
  else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) collectStrings(item, `${path}.${key}`, out);
  }
}

const CUSTOMER_QUOTE_PATH = /testimonialQuote$/;

const problems: string[] = [];
for (const [locale, messages] of [["en-US", enUS], ["zh-CN", zhCN]] as const) {
  const strings: Array<[string, string]> = [];
  collectStrings(messages, locale, strings);
  for (const [path, text] of strings) {
    if (CUSTOMER_QUOTE_PATH.test(path)) continue;
    for (const rule of findClaims(text)) problems.push(`${path}: ${rule}: "${text.slice(0, 90)}"`);
    if (/whoItsForItems\[\d+\]$/.test(path) && namesMedicalCondition(text)) {
      problems.push(`${path}: names a medical condition as who it's for: "${text}"`);
    }
  }
}

const COPY_IN_CODE = [
  "app/layout.tsx",
  "lib/seo/jsonld-organization.ts",
  "app/[lang]/blog/(index)/layout.tsx",
  "app/[lang]/blog/(index)/blog-metadata.ts",
  "app/[lang]/blog/(index)/blog-results.tsx",
  "app/[lang]/blog/(index)/blog-topics.tsx",
  "app/[lang]/mp-config/page.tsx",
  "lib/seo/guides-content.ts",
  "lib/ecommerce/inventory-sync.ts",
  "lib/seo/page-meta.ts",
  "app/[lang]/mbolster-config/page.tsx",
];
for (const rel of COPY_IN_CODE) {
  const source = readFileSync(join(process.cwd(), rel), "utf8").replace(/(["'`])\/[^"'`\s]*\1/g, '""');
  for (const rule of findClaims(source)) problems.push(`${rel}: ${rule}`);
}

assert.deepEqual(problems, [], `claim phrases in site copy (D2, PRD-guides-content):\n${problems.join("\n")}\n`);
console.log("claims.check.ts: ok");
