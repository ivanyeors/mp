/**
 * Issue #61: carousel arrow contrast + scroll-snap (token asserts).
 * Run: npx tsx components/ui/apple-cards-carousel.check.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const src = readFileSync(join(ROOT, "components/ui/apple-cards-carousel.tsx"), "utf8");

// Scroll-snap: track is snap-mandatory, cards snap-start.
assert.match(src, /snap-x snap-mandatory/);
assert.match(src, /snap-start/);

// Arrows use semantic theme tokens (visible in light + dark).
assert.match(src, /text-foreground/);
assert.match(src, /bg-background\/80/);

// Arrow buttons carry no hardcoded gray. Scope to the nav-arrow block so the
// unrelated card-body bg-gray-100 (left intentionally untouched) doesn't trip us.
const arrowBlock = src.slice(src.indexOf("flex justify-end gap-2"), src.indexOf("</CarouselContext.Provider>"));
assert.doesNotMatch(arrowBlock, /bg-gray-100/);
assert.doesNotMatch(arrowBlock, /text-gray-500/);
// No hardcoded hex color on the arrows.
assert.doesNotMatch(arrowBlock, /#[0-9a-fA-F]{3,6}\b/);

// Mobile trailing spacer trimmed (was last:pr-[5%]).
assert.doesNotMatch(src, /last:pr-\[5%\]/);
assert.match(src, /max-md:mr-0/);

// The cards are in the server's HTML, so their entrance is CSS: a scripted one
// (motion's `initial={{ opacity: 0 }}`) hides them until the page has hydrated.
const itemMark = src.lastIndexOf('data-ui="apple-cards-carousel-item"');
assert.ok(itemMark > 0, "the card wrapper is marked data-ui=apple-cards-carousel-item");
const itemTag = src.slice(src.lastIndexOf("<", itemMark), src.indexOf("{item}", itemMark));
assert.match(itemTag, /^<div\s/, "the card wrapper is a plain div, not a scripted one");
assert.match(itemTag, /animate-in fade-in-0 slide-in-from-bottom-5/, "the entrance is CSS");
assert.doesNotMatch(itemTag, /initial=|whileInView=|opacity: ?0/, "nothing hides the cards before hydration");
assert.doesNotMatch(src, /from ["'](?:framer-motion|motion)(?:\/[^"']*)?["']/, "the carousel does not import motion");

console.log("apple-cards-carousel.check.ts: ok");
