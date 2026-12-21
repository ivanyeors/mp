import { isFieldId } from "../../../lib/star-catch/field";
import { replay } from "../../../lib/star-catch/round";
import { RULES } from "../../../lib/star-catch/rules";
import { aimedTaps } from "../../../lib/star-catch/__tests__/bots";

const [seedArg, field] = process.argv.slice(2);
const seed = Number(seedArg);
if (!Number.isSafeInteger(seed) || !isFieldId(field)) throw new Error("usage: honest-run.ts <seed> <wide|tall>");
const taps = aimedTaps(seed, field, { rainbows: true });
const played = replay(RULES, seed, field, taps);
if (!played) throw new Error("the honest taps do not replay");
process.stdout.write(`${JSON.stringify({ taps, score: played.result.score, stats: played.result })}\n`);
