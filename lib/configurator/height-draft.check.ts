import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  displayHeight,
  heightInchesRoundTrip,
  heightLimitMessage,
  normalizeHeightDraft,
} from "./height-draft";
import { CM_PER_INCH, inchesToCm, roundCm } from "@/lib/rules-engine/units";

assert.equal(normalizeHeightDraft("m", "1."), null);
assert.equal(normalizeHeightDraft("m", "1.68"), "168");
assert.equal(normalizeHeightDraft("cm", "168.5"), "168.5");
assert.equal(normalizeHeightDraft("in", "66"), String(roundCm(66 * CM_PER_INCH)));
assert.equal(normalizeHeightDraft("m", ""), null);
assert.equal(normalizeHeightDraft("cm", "79"), null);
assert.equal(normalizeHeightDraft("m", "2.51"), null);
assert.equal(displayHeight("m", "168"), "1.68");
assert.equal(displayHeight("cm", "168"), "168");
assert.equal(displayHeight("in", String(66 * CM_PER_INCH)), "66");
assert.equal(heightInchesRoundTrip(66), roundCm(66 * CM_PER_INCH));

const engine = { minCm: roundCm(inchesToCm(48)), maxCm: roundCm(inchesToCm(78)) };
assert.equal(normalizeHeightDraft("in", "48", engine), String(engine.minCm), "a height on the Rules Engine minimum is accepted");
assert.equal(normalizeHeightDraft("in", "78", engine), String(engine.maxCm), "and on its maximum");
assert.equal(normalizeHeightDraft("in", "47.99", engine), null);
assert.equal(normalizeHeightDraft("in", "78.01", engine), null);
assert.equal(normalizeHeightDraft("cm", "122", engine), "122");
assert.equal(heightLimitMessage("in", engine), "Enter a height between 48 and 78 in");
assert.equal(heightLimitMessage("cm", engine), "Enter a height between 122 and 198.1 cm");
assert.equal(heightLimitMessage("m", engine), "Enter a height between 1.22 and 1.98 m");
assert.equal(heightLimitMessage("cm"), "Enter a height between 80 and 250 cm", "no published limits: the human range");
assert.equal(normalizeHeightDraft("cm", "260", { minCm: 100, maxCm: 300 }), null, "never wider than a human height");

const client = readFileSync(
  "app/[lang]/mbolster-config/mbolster-config-client.tsx",
  "utf8",
);
assert.match(client, /heightUnit: "in"/);
assert.match(client, /TabsTrigger value="in"/);
assert.match(client, /TabsTrigger value="cm"/);
assert.match(client, /value=\{heightDraft\}/);
assert.match(client, /onChange=\{\(e\) => setHeightDraft\(e\.target\.value\)\}/);

console.log("height-draft self-check ok: inches default; cm toggle; incomplete decimals gated");
