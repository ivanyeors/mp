/**
 * First-load JavaScript of one route, split by the layout or page that brings
 * it in. Run after `next build`.
 *
 * Usage: node scripts/perf/first-load-js.mjs "[lang]/faq" [v]
 * `v` also lists the largest chunks of each group.
 */
import fs from "node:fs"; import vm from "node:vm"; import zlib from "node:zlib"; import path from "node:path";
const route = process.argv[2];
const dir = path.join(".next/server/app", route);
const src = fs.readFileSync(path.join(dir, "page_client-reference-manifest.js"), "utf8");
const ctx = { globalThis: {} }; ctx.globalThis.__RSC_MANIFEST = {}; vm.runInNewContext(src, ctx);
const man = Object.values(ctx.globalThis.__RSC_MANIFEST)[0];
const size = (f) => { try { const b = fs.readFileSync(path.join(".next", f)); return [b.length, zlib.gzipSync(b, {level: 9}).length]; } catch { return [0,0]; } };
const seen = new Set(); let total = 0;
const bm = JSON.parse(fs.readFileSync(path.join(dir, "page", "build-manifest.json"), "utf8"));
const groups = { "(runtime)": [...(bm.rootMainFiles ?? []), ...(bm.polyfillFiles ?? [])], ...man.entryJSFiles };
for (const [entry, files] of Object.entries(groups)) {
  let g = 0; const fresh = [];
  for (const f of files) { if (!f.endsWith(".js") || seen.has(f)) continue; seen.add(f); const [, gz] = size(f); g += gz; fresh.push([f, gz]); }
  total += g;
  console.log(`${entry}: +${(g/1024).toFixed(0)} KB gz in ${fresh.length} new chunks`);
  if (process.argv[3]) for (const [f, gz] of fresh.sort((a,b)=>b[1]-a[1]).slice(0, 12)) console.log(`    ${(gz/1024).toFixed(1)} KB  ${f}`);
}
console.log(`TOTAL first-load JS: ${(total/1024).toFixed(0)} KB gz`);
