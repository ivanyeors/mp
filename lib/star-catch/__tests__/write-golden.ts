import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { RULES } from "../rules";
import { replay } from "../round";
import { buildStars } from "../schedule";
import { SIM_VERSION } from "../version";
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
writeFileSync(file, `${JSON.stringify({ sim: SIM_VERSION, sourceSha256: coreSourceSha256(), cases })}\n`);
console.log(`wrote ${cases.length} cases to ${file}`);
