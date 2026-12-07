import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..", "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

const inputs = (src: string) => src.match(/<Input\b[\s\S]*?\/>/g) ?? [];

const mpConfig = read("app/[lang]/mp-config/mp-config-client.tsx");
const mbolster = read("app/[lang]/mbolster-config/mbolster-config-client.tsx");

const mpInputs = inputs(mpConfig);
const measurementInputs = mpInputs.filter((i) => i.includes("setMeasureDraft("));
assert.equal(measurementInputs.length, 4, "the four Mpillow measurement fields");
for (const key of ["shoulderLength", "neckToBack", "headToBack", "neckLength"]) {
  const field = measurementInputs.find((i) => i.includes(`setMeasureDraft("${key}"`));
  assert.ok(field, `${key} field found`);
  assert.match(
    field,
    new RegExp(`if \\(enterContinues\\(e, measureContinueEnabled\\("${key}"\\)\\)\\) continueMeasure\\("${key}"\\);`),
    `Enter on ${key} runs its Continue, gated like the button`,
  );
  assert.match(field, /enterKeyHint="next"/, `${key} shows Next on a phone keyboard`);
  assert.match(
    mpConfig,
    new RegExp(`onClick=\\{\\(\\) => continueMeasure\\("${key}"\\)\\}\\s*disabled=\\{!measureContinueEnabled\\("${key}"\\)\\}`),
    `${key}'s Continue button and Enter share one handler and one enabled state`,
  );
}

const nameField = mpInputs.find((i) => i.includes('id="mp-name"'));
const emailField = mpInputs.find((i) => i.includes('id="mp-email"'));
assert.ok(nameField && emailField, "name and email fields found");
assert.match(nameField, /enterContinues\(e, emailFirst \|\| nameContinueEnabled\)/, "Enter on the name field moves on");
assert.match(nameField, /getElementById\("mp-email"\)\?\.focus\(\)/, "with the email field below, Enter on the name goes to the email");
assert.match(emailField, /if \(enterContinues\(e, nameContinueEnabled\)\) continueName\(\);/, "Enter on the email runs the name step's Continue");
assert.match(mpConfig, /<Button onClick=\{continueName\} disabled=\{!nameContinueEnabled\}>/, "the name step's button uses the same handler");

const heightField = inputs(mbolster).find((i) => i.includes("setHeightDraft(e.target.value)"));
assert.ok(heightField, "Mbolster height field found");
assert.match(heightField, /if \(enterContinues\(e, heightContinueEnabled\)\) continueHeight\(\);/, "Enter on height runs its Continue");
assert.match(mbolster, /<Button onClick=\{continueHeight\} disabled=\{!heightContinueEnabled\}>/, "the height button uses the same handler");

console.log("continue-on-enter check: ok");
