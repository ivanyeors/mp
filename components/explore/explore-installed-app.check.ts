import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const source = readFileSync(path.join(import.meta.dirname, "explore-experience.tsx"), "utf8");

assert.match(
  source,
  /<main\s+className="fixed inset-0 overflow-hidden[^"]*\bstandalone:bottom-auto\b[^"]*\bstandalone:h-lvh\b/,
  "in the installed iPhone app (iOS 26) a fixed inset-0 box stops one status-bar height above the screen's bottom edge, leaving a stripe of page background: the sky and scene must reach 100lvh there",
);
assert.match(
  source,
  /"pointer-events-none absolute inset-0 flex flex-col[^"]*\bstandalone:bottom-auto\b[^"]*\bstandalone:h-dvh\b/,
  "the words and buttons stay in 100dvh, the part of the screen the page is sure to show, so the footer is never under that stripe",
);
assert.match(
  source,
  /behind = toHex\(\(quiet \? sky\.palette : ROUND_SKY\)\.seaDeep\);[\s\S]*html,body\{background:\$\{behind\}\}/,
  "the page behind Explore is the sea's colour, night's during a round, so whatever iOS paints in that stripe is sea: not the dark-mode #0a0a0a, nor daytime blue under a night scene",
);
const css = readFileSync(path.join(import.meta.dirname, "../../app/globals.css"), "utf8");
assert.match(
  css,
  /@media \(display-mode: standalone\), \(display-mode: fullscreen\) \{[^}]*html \{\s*min-height: min\(100lvh, calc\(100% \+ var\(--safe-top\)\)\);/,
  "h-lvh alone is not enough: iOS clips fixed elements at the short viewport, and grows it to the full screen only when the document itself is taller",
);

console.log("explore-installed-app: ok");
