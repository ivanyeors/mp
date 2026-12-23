import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const src = readFileSync(
  join(ROOT, "app/[lang]/settings/blogs/[id]/blog-editor-client.tsx"),
  "utf8",
);

assert.match(src, /text-sm max-md:text-base/, "expected max-md:text-base on raw inputs");
const textSm = (src.match(/\btext-sm\b/g) ?? []).length;
const zoomSafe = (src.match(/text-sm max-md:text-base/g) ?? []).length;
assert.ok(
  zoomSafe >= 8,
  `expected all 8 raw inputs and textareas zoom-safe (got ${zoomSafe} of ${textSm} text-sm)`,
);

assert.match(src, /useIsMobile/, "expected useIsMobile import/usage");
assert.match(
  src,
  /height=\{isMobile \? "60dvh" : 500\}/,
  "expected mobile-driven MDEditor height",
);
assert.match(
  src,
  /commands=\{isMobile \? MOBILE_MD_COMMANDS : undefined\}/,
  "expected reduced mobile toolbar commands",
);

assert.doesNotMatch(src, /<select\b/, "expected our Select, not a browser <select>");

console.log("blog-editor-mobile.check.ts: ok");
