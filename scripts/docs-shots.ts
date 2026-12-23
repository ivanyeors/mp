// Take the screenshots the Admin Panel's Documentation shows.
//
//   pnpm docs:shots                 every screenshot a guide declares
//   pnpm docs:shots orders rma      only these guides' (a guide's slug, or the start of a screenshot's id)
//   pnpm docs:shots --check         change nothing; exit 1 and list what is out of date
//   pnpm docs:shots --broken        change nothing; exit 1 only when a guide no longer matches its screen
//
// --broken is what .github/workflows/docs-shots.yml runs. The fingerprint that
// decides "out of date" includes where things sit, which moves with a machine's
// fonts, so on another machine --check would call every picture out of date. A
// callout, click or page that is not there is the same on every machine.
//
// Each guide in lib/admin-docs/pages/ declares its screenshots beside the step
// they illustrate: the page, what to click first, what to number. This runs the
// preview skill's app (the real `next dev` on made-up data, no real keys), takes
// them all, and writes lib/admin-docs/shots/<id>.webp and lib/admin-docs/shots.json.
//
// A screenshot is rewritten only when the screen it shows changed. "Changed" is
// read from the page, not from pixels: the preview's sample data is dated from
// today, so two pictures of an untouched screen differ in every date on it.
// shoot.mjs fingerprints the elements on show with digits and dates masked, and
// a picture whose fingerprint is the one in shots.json is left alone. So a run
// after a change to one screen touches that screen's files and no others.
//
// A callout whose element is no longer on the screen, a page that errors, or a
// click that finds nothing fails the run and names the screenshot: that guide's
// words are out of date too.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import sharp from "sharp";
import { PAGE_GUIDES } from "../lib/admin-docs/pages";
import { guideShots, type ShotRecord } from "../lib/admin-docs/registry";
import { SHOT_DIR } from "../lib/admin-docs/shot-file";
import type { DocShot, DocShotCrop } from "../lib/admin-docs/types";

const repo = resolve(__dirname, "..");
const preview = join(repo, ".claude/skills/preview/preview");
const shotDir = join(repo, SHOT_DIR);
const manifestPath = join(repo, "lib/admin-docs/shots.json");

const WIDTH = 1280;
const HEIGHT = 800;
const SCALE = 1.5;
const QUALITY = 78;

const args = process.argv.slice(2);
const brokenOnly = args.includes("--broken");
const check = brokenOnly || args.includes("--check");
const only = args.filter((a) => !a.startsWith("--"));

const CROPS: Record<string, string | undefined> = {
  page: undefined,
  content: '[data-slot="sidebar-inset"]',
  dialog: '[role="dialog"]',
};
function cropSelector(crop: DocShotCrop): string | undefined {
  return crop.startsWith("css:") ? crop.slice(4) : CROPS[crop];
}

type Planned = { shot: DocShot; crop: DocShotCrop };
const planned: Planned[] = PAGE_GUIDES.flatMap((guide) =>
  guideShots(guide)
    .filter((shot) => only.length === 0 || only.some((o) => o === guide.slug || shot.id.startsWith(o)))
    .map((shot) => ({ shot, crop: shot.crop ?? "content" })),
);

const ids = new Map<string, number>();
for (const { shot } of planned) ids.set(shot.id, (ids.get(shot.id) ?? 0) + 1);
const twice = [...ids].filter(([, n]) => n > 1).map(([id]) => id);
if (twice.length) {
  console.error(`Two screenshots share an id: ${twice.join(", ")}`);
  process.exit(2);
}
if (planned.length === 0) {
  console.error(only.length ? `No guide or screenshot matches ${only.join(", ")}.` : "No guide declares a screenshot.");
  process.exit(only.length ? 2 : 0);
}

const manifest: Record<string, ShotRecord> = JSON.parse(readFileSync(manifestPath, "utf8"));
mkdirSync(shotDir, { recursive: true });
// DOCS_SHOTS_OUT keeps the pictures as taken (the workflow uploads them).
const keep = process.env.DOCS_SHOTS_OUT ? resolve(process.env.DOCS_SHOTS_OUT) : null;
if (keep) mkdirSync(keep, { recursive: true });
const work = keep ?? mkdtempSync(join(tmpdir(), "docs-shots-"));

type Result = {
  name?: string;
  file: string | null;
  size?: { w: number; h: number };
  marks?: ({ x: number; y: number; w: number; h: number } | null)[];
  sig?: string;
  problems: string[];
};

const groups = new Map<string, Planned[]>();
for (const p of planned) {
  const key = JSON.stringify([p.shot.scenario ?? "default", p.shot.as ?? ""]);
  groups.set(key, [...(groups.get(key) ?? []), p]);
}

async function main() {
  const round = (n: number) => Math.round(n * 10000) / 10000;
  const problems: string[] = [];
  const updated: string[] = [];
  const moved: string[] = [];
  let same = 0;

  for (const [key, group] of groups) {
    const [scenario, as] = JSON.parse(key) as [string, string];
    console.log(`\n${group.length} screenshot${group.length === 1 ? "" : "s"}, scenario ${scenario}${as ? `, as ${as}` : ""}`);
    const base = join(work, createHash("sha1").update(key).digest("hex").slice(0, 8));
    const take = (items: typeof group, out: string): Result[] | null => {
      const planFile = `${out}.json`;
      writeFileSync(
        planFile,
        JSON.stringify(
          items.map(({ shot, crop }) => ({
            path: shot.path,
            name: shot.id,
            clicks: shot.clicks ?? [],
            waitFor: shot.waitFor,
            width: shot.width,
            crop: cropSelector(crop),
            marks: (shot.marks ?? []).map((m) => m.find),
          })),
        ),
      );
      spawnSync(
        preview,
        [
          "shoot",
          "--scenario", scenario,
          ...(as ? ["--as", as] : []),
          "--desktop", "--viewport-only", "--hide-dock", "--reset-each",
          "--width", String(WIDTH), "--height", String(HEIGHT), "--scale", String(SCALE),
          "--plan", planFile,
          "--out", out,
        ],
        { cwd: repo, stdio: ["ignore", "ignore", "inherit"] },
      );
      const reportFile = join(out, "report.json");
      return existsSync(reportFile) ? (JSON.parse(readFileSync(reportFile, "utf8")).results as Result[]) : null;
    };
    const failed = (r: Result | undefined) =>
      !r || !r.file || !r.size || !r.sig || r.problems.length > 0 || (r.marks ?? []).some((m) => !m);

    // Start from the sample data as written, not as an earlier visit left it.
    spawnSync(preview, ["reset", "--scenario", scenario], { cwd: repo, stdio: "ignore" });
    const first = take(group, base);
    if (!first) {
      problems.push(`scenario ${scenario}: the preview took no screenshots (run \`.claude/skills/preview/preview logs\`)`);
      continue;
    }
    // A page that is still compiling, or the first one after the sample data
    // was swapped, can be caught before it settles: take what failed once more
    // before calling it a problem.
    const again = group.filter(({ shot }) => failed(first.find((x) => x.name === shot.id)));
    const second = again.length ? take(again, `${base}-again`) ?? [] : [];
    // A shot may name problems the preview is known to have behind the part
    // it shows (`tolerate`): a calendar with no Google account to read, behind
    // a dialog that is the picture.
    const known = new Map(group.map(({ shot }) => [shot.id, shot.tolerate ?? []]));
    const results = first
      .map((r) => second.find((x) => x.name === r.name) ?? r)
      .map((r) => ({ ...r, problems: r.problems.filter((p) => !(known.get(r.name ?? "") ?? []).some((t) => p.includes(t))) }));

    for (const { shot } of group) {
      const r = results.find((x) => x.name === shot.id);
      if (failed(r) || !r?.size || !r.file || !r.sig) {
        for (const p of r?.problems.length ? r.problems : ["no screenshot was taken"]) problems.push(`${shot.id}: ${p}`);
        continue;
      }
      const marks = (r.marks ?? []).map((m) => ({ x: round(m!.x), y: round(m!.y), w: round(m!.w), h: round(m!.h) }));
      const before = manifest[shot.id];
      const file = join(shotDir, `${shot.id}.webp`);
      if (before && before.sig === r.sig && before.w === r.size.w && before.h === r.size.h && existsSync(file)) {
        // A callout round a date or a count is a few pixels wider one day than
        // the next. Within 2% of the picture it has not moved.
        const still =
          before.marks.length === marks.length &&
          before.marks.every((b, i) => (["x", "y", "w", "h"] as const).every((k) => Math.abs(b[k] - marks[i][k]) <= 0.02));
        if (still) same++;
        else {
          moved.push(shot.id);
          if (!check) manifest[shot.id] = { ...before, marks };
        }
        continue;
      }
      updated.push(shot.id);
      if (check) continue;
      const webp = await sharp(r.file).webp({ quality: QUALITY, effort: 6 }).toBuffer();
      writeFileSync(file, webp);
      manifest[shot.id] = {
        w: r.size.w,
        h: r.size.h,
        sig: r.sig,
        hash: createHash("sha1").update(webp).digest("hex").slice(0, 10),
        marks,
      };
    }
  }
  if (!keep) rmSync(work, { recursive: true, force: true });

  // A screenshot no guide declares any more goes, but only on a run of everything.
  const gone: string[] = [];
  if (only.length === 0) {
    const declared = new Set(planned.map((p) => p.shot.id));
    for (const id of Object.keys(manifest)) {
      if (declared.has(id)) continue;
      gone.push(id);
      if (!check) delete manifest[id];
    }
    for (const f of readdirSync(shotDir)) {
      const id = f.replace(/\.webp$/, "");
      if (!f.endsWith(".webp") || declared.has(id)) continue;
      if (!gone.includes(id)) gone.push(id);
      if (!check) rmSync(join(shotDir, f));
    }
  }

  if (!check) {
    const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)));
    writeFileSync(manifestPath, `${JSON.stringify(sorted, null, 2)}\n`);
  }

  console.log("");
  const say = (list: string[], what: string) => list.length && console.log(`${what}: ${list.join(", ")}`);
  say(updated, brokenOnly ? "Differs on this machine" : check ? "Out of date" : "Updated");
  say(moved, check ? "Callouts moved" : "Callouts moved, picture kept");
  say(gone, check ? "No longer declared" : "Removed");
  console.log(`${same} unchanged.`);
  if (problems.length) {
    console.log(`\n${problems.length} problem${problems.length === 1 ? "" : "s"} (fix the guide's words or its screenshot, then run this again):`);
    for (const p of problems) console.log(`  - ${p}`);
  }
  // The record .claude/skills/preview/hooks/docs-check reads: these screens
  // are now the ones the Documentation shows.
  if (!check && !only.length && !problems.length) {
    const snapshot = spawnSync(join(repo, ".claude/skills/preview/hooks/ui-snapshot"), { cwd: repo, encoding: "utf8" });
    if (snapshot.status === 0 && existsSync(join(repo, ".preview"))) writeFileSync(join(repo, ".preview/docs-seen"), snapshot.stdout);
  }

  const stale = check && !brokenOnly && (updated.length > 0 || moved.length > 0 || gone.length > 0);
  if (stale) console.log("\nRun `pnpm docs:shots` and commit lib/admin-docs/shots/ and shots.json.");
  process.exit(problems.length || stale ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
