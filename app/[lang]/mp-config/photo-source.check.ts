import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const source = readFileSync(
  join(process.cwd(), "app/[lang]/mp-config/mp-config-client.tsx"),
  "utf8",
);

const photoInputs = source.match(/<input\s[^>]*?type="file"[^>]*?accept="image\/\*"[^>]*?>/g) ?? [];
assert.equal(photoInputs.length, 2, "front and side photo inputs");

for (const input of photoInputs) {
  assert.doesNotMatch(input, /capture=/, "a capture attribute opens the camera only and hides the photo library");
}

assert.equal(source.match(/"Take or choose photo"/g)?.length, 2);
assert.doesNotMatch(source, /"Take photo"|"Retake"/);

console.log("photo-source.check: both photo inputs offer the camera and the photo library");
