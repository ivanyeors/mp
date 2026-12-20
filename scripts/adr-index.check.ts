// docs/adr/README.md says a new record "adds its line here". Two records
// shared the number 0036 and one of them was never listed, so nobody found it
// from the index. This fails when a record has no line, or a line has no file.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = join(process.cwd(), "docs/adr");
const files = readdirSync(dir).filter((name) => /^\d{4}-.+\.md$/.test(name));
const linked = [...readFileSync(join(dir, "README.md"), "utf8").matchAll(/\]\((\d{4}-[^)#]+\.md)\)/g)].map((m) => m[1]);

const unlisted = files.filter((name) => !linked.includes(name));
const dangling = [...new Set(linked)].filter((name) => !files.includes(name));

assert.deepEqual(unlisted, [], `Add a line to docs/adr/README.md for: ${unlisted.join(", ")}`);
assert.deepEqual(dangling, [], `docs/adr/README.md links to records that do not exist: ${dangling.join(", ")}`);
console.log("adr-index.check.ts: ok");
