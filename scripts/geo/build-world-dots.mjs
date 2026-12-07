#!/usr/bin/env node
/**
 * Builds lib/geo/world-dots.ts, the dotted world map behind the country page.
 *
 * It needs map data that is not a dependency of this repo. Fetch it into a
 * scratch folder and pass that folder:
 *
 *   mkdir /tmp/geo && cd /tmp/geo && npm init -y
 *   npm i world-atlas@2 topojson-client d3-geo i18n-iso-countries
 *   node scripts/geo/build-world-dots.mjs /tmp/geo
 *
 * Each land point on a 2.5 degree grid becomes one dot, filed under the region
 * of the country it falls in (lib/shipping/countries.ts). Each country also
 * gets one point, the middle of its largest landmass, for the marker.
 */
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const scratch = process.argv[2];
if (!scratch) {
  console.error("usage: node scripts/geo/build-world-dots.mjs <folder with node_modules>");
  process.exit(1);
}
const require = createRequire(resolve(scratch, "package.json"));
const { feature } = require("topojson-client");
const { geoContains, geoCentroid, geoArea } = require("d3-geo");
const iso = require("i18n-iso-countries");
const { COUNTRIES, REGIONS } = await import("../../lib/shipping/countries.ts");

const STEP = 2.5;
const NORTH = 75;
const SOUTH = -57.5;
const COLS = 360 / STEP;
const ROWS = (NORTH - SOUTH) / STEP + 1;

const topo = JSON.parse(readFileSync(require.resolve("world-atlas/countries-50m.json"), "utf8"));
const features = feature(topo, topo.objects.countries).features;
const regionOf = new Map(COUNTRIES.map((c) => [c.code, c.region]));
const alpha2 = (f) => (f.id ? iso.numericToAlpha2(String(f.id).padStart(3, "0")) : undefined);

const boxes = features.map((f) => {
  let w = 180, e = -180, s = 90, n = -90;
  const walk = (ring) => {
    for (const [lon, lat] of ring) {
      if (lon < w) w = lon;
      if (lon > e) e = lon;
      if (lat < s) s = lat;
      if (lat > n) n = lat;
    }
  };
  const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const poly of polys) walk(poly[0]);
  return { f, w, e, s, n };
});

const dots = Object.fromEntries([...REGIONS.map((r) => r.key), "other"].map((k) => [k, []]));
for (let row = 0; row < ROWS; row++) {
  const lat = NORTH - row * STEP;
  for (let col = 0; col < COLS; col++) {
    const lon = -180 + col * STEP + STEP / 2;
    const hit = boxes.find((b) => lon >= b.w && lon <= b.e && lat >= b.s && lat <= b.n && geoContains(b.f, [lon, lat]));
    if (!hit) continue;
    dots[regionOf.get(alpha2(hit.f)) ?? "other"].push(col, row);
  }
}

const toGrid = ([lon, lat]) => [
  Math.round(((lon + 180) / STEP - 0.5) * 10) / 10,
  Math.round(((NORTH - lat) / STEP) * 10) / 10,
];
const points = {};
for (const f of features) {
  const code = alpha2(f);
  if (!code || !regionOf.has(code)) continue;
  const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  const largest = polys
    .map((coordinates) => ({ type: "Polygon", coordinates }))
    .sort((a, b) => geoArea(b) - geoArea(a))[0];
  points[code] = toGrid(geoCentroid(largest));
}

const body = `export const WORLD_GRID = { cols: ${COLS}, rows: ${ROWS} } as const;

export const REGION_DOTS: Record<string, readonly number[]> = ${JSON.stringify(dots)};

export const COUNTRY_POINT: Record<string, readonly [number, number]> = ${JSON.stringify(
  Object.fromEntries(Object.entries(points).sort(([a], [b]) => a.localeCompare(b))),
)};
`;
writeFileSync(new URL("../../lib/geo/world-dots.ts", import.meta.url), body);
const total = Object.values(dots).reduce((n, d) => n + d.length / 2, 0);
console.log(`world-dots: ${total} dots, ${Object.keys(points).length} country points`);
