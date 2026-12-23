import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

import { effectiveFillingColors, xrayColorVarStyle } from "./color-overrides";
import { fillingVisual } from "./visuals";

const subtypes = ["3D (S)", "6D (Round)", "6D+ (Folded)"];
const defaults = effectiveFillingColors(subtypes, []);
assert.ok(defaults.every((r) => !r.overridden), "no rows → all defaults");
const withOverride = effectiveFillingColors(subtypes, [{ subtype: "3D (S)", color: "#123456" }]);
assert.equal(withOverride[0].color, "#123456", "override wins");
assert.equal(withOverride[0].shape, fillingVisual("3D (S)").shape, "override never touches shape");
assert.deepEqual(
  xrayColorVarStyle([{ subtype: "3D (S)", color: "#123456" }]),
  { "--xray-fill-3d-s": "#123456" },
  "style object defines exactly the overridden CSS variable",
);
assert.deepEqual(xrayColorVarStyle([]), {}, "cleared → variable absent, var() falls back");

const page = readFileSync("app/[lang]/settings/inventory/configure/product-visualize.tsx", "utf8");
assert.match(page, /FILLING_SHAPE_PATHS\[row\.shape\]/, "thumbnail uses the one asset pipeline");
assert.match(page, /aria-label=\{`\$\{row\.subtype\} shape \(read-only\)`\}/, "shape rendered as read-only thumbnail");
assert.match(page, /type="color"/, "native color input edits the override");
assert.match(page, /row\.overridden \? "Override" : "Default"/, "default vs override distinguished");
assert.doesNotMatch(page, /onChange[^\n]*shape/i, "no control writes shape");

const route = readFileSync("app/[lang]/settings/product-builder/filling-visuals/route.ts", "utf8");
assert.doesNotMatch(route, /shape\s*:/i, "API accepts no shape field — color only");
assert.equal(
  route.match(/const denied = await requireAdmin\('configure'\)/g)?.length,
  1,
  "GET is gated by the View key (settings-route policy)",
);
assert.equal(
  route.match(/const denied = await requireAdmin\('configure-edit'\)/g)?.length,
  2,
  "POST and DELETE are gated by the Edit key",
);
assert.match(route, /export async function GET/, "read path for the settings table");

const assist = readFileSync("app/api/mp-config/assist/route.ts", "utf8");
assert.match(assist, /filling_color_overrides/, "assist response includes overrides (no deploy needed)");
assert.match(assist, /colorOverrides/, "overrides surfaced to the panel fetch");

const panel = readFileSync("components/configurator/staff-assist-panel.tsx", "utf8");
assert.match(panel, /onColorOverridesChange\?\.\(d\.colorOverrides \?\? \[\]\)/, "panel lifts overrides");

const client = readFileSync("app/[lang]/mp-config/mp-config-client.tsx", "utf8");
assert.match(
  client,
  /<XrayFrame [^>]*style=\{xrayColorVars\}>(?:(?!<\/XrayFrame>)[\s\S])*<XrayPillow/,
  "the CSS variables go on the frame that holds <XrayPillow>, so var() resolves",
);
assert.match(
  readFileSync("components/spatial/xray-frame.tsx", "utf8"),
  /style=\{\{[^\n]*\.\.\.style \}\}\s*>\s*\{children\}/,
  "the frame spreads that style onto the box around its children",
);
assert.match(
  client,
  /xrayColorVarStyle\(\s*assistColorOverrides\.length \? assistColorOverrides : shopColorOverrides \?\? \[\]/,
  "style built by the shared resolver — staff overrides win, shop response covers guests",
);

console.log("color-overrides.check: all assertions passed");
