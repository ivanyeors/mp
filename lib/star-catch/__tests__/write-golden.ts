import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { RULES } from "../rules";
import { replay } from "../round";
import { buildStars } from "../schedule";
import { SIM_VERSION } from "../version";
import { changedCases, formatGolden, type GoldenFile } from "./golden-compare";
import { coreSourceSha256, sha256 } from "./helpers";
import { buildCases } from "./scenarios";

const cases = buildCases().map((c) => {
  const out = replay(RULES, c.seed, c.field, c.taps);
  if (!out) throw new Error(`${c.name}: replay refused its own taps`);
  return {
    name: c.name,
    seed: c.seed,
    field: c.field,
    taps: c.taps,
    scheduleSha256: sha256(buildStars(RULES, c.seed, c.field)),
    result: out.result,
    eventsSha256: sha256(out.events),
  };
});

const file = join(__dirname, "golden.json");
const before = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as GoldenFile) : null;
const after: GoldenFile = { sim: SIM_VERSION, sourceSha256: coreSourceSha256(), cases };
const changed = changedCases(before, after);
if (changed.length) {
  console.error(
    `Refusing to rewrite golden.json: these cases would change under the same SIM_VERSION (${SIM_VERSION}):\n` +
      `${changed.map((c) => `  ${c}`).join("\n")}\n` +
      "Stored runs are re-scored with the code of their version. Bump SIM_VERSION in lib/star-catch/version.ts, then run this again.",
  );
  process.exit(1);
}
writeFileSync(file, formatGolden(after));
console.log(`wrote ${cases.length} cases to ${file}`);
