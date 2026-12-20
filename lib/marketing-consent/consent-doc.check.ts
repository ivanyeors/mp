import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CONSENT_SOURCES } from "@/lib/marketing-consent/state";

const doc = readFileSync(join(process.cwd(), "docs/data-flows/marketing-consent.md"), "utf8");
const start = doc.indexOf("## Every writer");
assert.ok(start !== -1, "docs/data-flows/marketing-consent.md lost its '## Every writer' table");
const end = doc.indexOf("\n## ", start + 1);
const table = doc.slice(start, end === -1 ? doc.length : end);
const documented = [...table.matchAll(/^\| `([a-z_]+)` \|/gm)].map((m) => m[1]);

const missing = CONSENT_SOURCES.filter((source) => !documented.includes(source));
const unknown = documented.filter((source) => !(CONSENT_SOURCES as readonly string[]).includes(source));

assert.deepEqual(missing, [], `Consent sources with no row in docs/data-flows/marketing-consent.md, "Every writer": ${missing.join(", ")}`);
assert.deepEqual(unknown, [], `"Every writer" rows for sources that are not in CONSENT_SOURCES: ${unknown.join(", ")}`);
console.log("consent-doc.check.ts: ok");
