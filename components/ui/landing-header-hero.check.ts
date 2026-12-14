/**
 * Slices 08–09: landing header Profile left + hero CTAs lower on mobile;
 * compact pill is logo-only, with booking in the dock and chat in the corner.
 * Run: npx tsx components/ui/landing-header-hero.check.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");
const header = read("components/ui/home-header.tsx");
const dock = read("components/ui/app-dock.tsx");
const hero = readFileSync(
  join(ROOT, "components/sections/landing/hero-section.tsx"),
  "utf8",
);

const expandedStart = header.indexOf('data-slot="home-header-expanded"');
assert.ok(expandedStart > 0, "expanded header marker present");
const expanded = header.slice(
  expandedStart,
  header.indexOf("</header>", expandedStart),
);
assert.match(expanded, /ProfileMenu/);
// The big logo goes home too, not only the compact pill shown after scrolling:
// on /shop the page opens with the expanded header, so that logo is the one clicked.
assert.match(
  expanded,
  /<Link href=\{homeHref\}[^>]*aria-label="Mpillow home"[^>]*>\s*<Image\s+src=\{LOGO_SRC\}/,
  "expanded logo links home",
);
assert.ok(
  expanded.indexOf("<ProfileMenu") < expanded.indexOf("src={LOGO_SRC}"),
  "Profile is left of logo",
);
const right = expanded.slice(expanded.indexOf("justify-end"));
assert.match(right, /LanguageToggle/);
assert.match(right, /ModeToggle/);
assert.doesNotMatch(right, /ProfileMenu/);
// The compact pill is just the logo; booking moved to the dock.
const compact = header.slice(0, expandedStart);
// The same dark-blue logo as the expanded header, on a white pill: the site has
// no light-blue logo for dark backgrounds.
assert.match(compact, /src=\{LOGO_SRC\}/);
assert.match(compact, /bg-white/);
assert.doesNotMatch(header, /LOGO_INV_SRC/);
assert.doesNotMatch(header, /openBookAppointment|SUPPORT_WHATSAPP_URL/);
assert.match(dock, /openBookAppointment/);
assert.doesNotMatch(dock, /openSupportChat/, "chat is its own corner button, not a dock item");
assert.match(read("components/support/support-chat-root.tsx"), /SupportChatLaunchButton/);

assert.match(hero, /mt-auto/);
assert.match(hero, /pb-\[var\(--mobile-bottom-clearance/);
assert.match(hero, /md:mt-0 md:pb-0/);
assert.match(hero, /flex h-full max-w-xl flex-col/);
assert.doesNotMatch(
  hero,
  /pb-\[calc\(3rem\+var\(--mobile-bottom-clearance/,
);

console.log("landing-header-hero.check.ts: ok");
