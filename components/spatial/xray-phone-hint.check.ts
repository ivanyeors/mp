import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const read = (file: string) => readFileSync(file, "utf8");
const HINT = "Tap a section to edit";

const frame = read("components/spatial/xray-frame.tsx");
const [box, hint] = frame.split("{phoneHint && (");
assert.ok(hint?.includes(HINT), "XrayFrame draws the phone hint");
assert.match(box, /aspectRatio:[\s\S]*\{children\}\s*<\/div>\s*$/, "the hint comes after the fixed-ratio box closes: under it as `absolute top-full` it took no room, and its second line lay over the card below");
const hintClass = hint.match(/className="([^"]*)"/)?.[1].split(/\s+/) ?? [];
for (const out of ["absolute", "fixed", "sticky", "truncate", "hidden", "max-md:hidden"]) {
  assert.ok(!hintClass.includes(out), `the hint is in normal flow with all its words: no "${out}"`);
}
assert.ok(!hintClass.some((c) => /^(max-)?h-|^line-clamp-|^-m/.test(c)), "nothing caps the hint's height or pulls the next card over it");
assert.ok(hintClass.includes("md:hidden"), "desktop has no hint, so its layout does not move");

assert.ok(
  hintClass.includes("peer-has-[[data-xray-dive]]/xray:invisible") && /className=\{cn\("peer\/xray /.test(box),
  "a dive hides the hint but keeps its room, so the page does not jump under the finger",
);
assert.match(read("components/spatial/xray-pillow.tsx"), /\{dived && editable && \(\s*<div [^>]*data-xray-dive>/, "the dive mark the hint hides on");

const hosts = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "app", "components"], { encoding: "utf8", maxBuffer: 1 << 26 })
  .split("\n")
  .filter((f) => f.endsWith(".tsx") && !/\.test\.tsx$/.test(f));
let editing = 0;
for (const file of hosts) {
  if (!existsSync(file)) continue;
  const source = read(file);
  if (source.includes(HINT)) assert.equal(file, "components/spatial/xray-frame.tsx", `${file} draws its own copy of the phone hint`);
  const pillow = source.match(/<XrayPillow\b[\s\S]*?\/>/)?.[0];
  if (!pillow?.includes("onPlacementsChange=")) continue;
  editing += 1;
  assert.match(source, /<XrayFrame\s+phoneHint=\{/, `${file} edits on the x-ray, so its frame carries the phone hint`);
}
assert.equal(editing, 2, "the editing hosts of XrayPillow are XrayEditor and the configurator; a new one is counted here");

console.log("xray-phone-hint.check: all assertions passed");
