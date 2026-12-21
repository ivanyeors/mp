import { isFieldId } from "../../../lib/star-catch/field";
import { replay } from "../../../lib/star-catch/round";
import { RULES } from "../../../lib/star-catch/rules";
import { SIM_VERSION } from "../../../lib/star-catch/version";
import { aimedTaps, FAST_MASHER } from "../../../lib/star-catch/__tests__/bots";

const [seedArg, field] = process.argv.slice(2);
if (seedArg === "--sim") {
  process.stdout.write(`${SIM_VERSION}\n`);
  process.exit(0);
}
const seed = Number(seedArg);
if (!Number.isSafeInteger(seed) || !isFieldId(field)) throw new Error("usage: honest-run.ts --sim | <seed> <wide|tall>");
const taps = aimedTaps(seed, field, { rainbows: true, mash: FAST_MASHER });
const played = replay(RULES, seed, field, taps);
if (!played) throw new Error("the honest taps do not replay");
process.stdout.write(`${JSON.stringify({ sim: SIM_VERSION, taps, score: played.result.score, stats: played.result })}\n`);
