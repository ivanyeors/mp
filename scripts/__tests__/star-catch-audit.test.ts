import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { tapsDigest } from "@/lib/star-catch/audit";
import { aimedTaps } from "@/lib/star-catch/__tests__/bots";
import { replay } from "@/lib/star-catch/round";
import { RULES } from "@/lib/star-catch/rules";
import { SIM_VERSION } from "@/lib/star-catch/version";

const dir = mkdtempSync(join(tmpdir(), "star-catch-audit-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function audit(args: string[], env: Record<string, string | undefined> = {}) {
  const r = spawnSync("node_modules/.bin/tsx", ["scripts/star-catch-audit.ts", ...args], {
    encoding: "utf8",
    env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "", ...env },
  });
  return { status: r.status, out: r.stdout.trim(), err: r.stderr.trim() };
}

function file(name: string, rows: unknown): string {
  const p = join(dir, name);
  writeFileSync(p, JSON.stringify(rows));
  return p;
}

const taps = aimedTaps(5, "wide");
const result = replay(RULES, 5, "wide", taps)!.result;
const row = (id: string, score = result.score) => ({ id, sim_version: SIM_VERSION, field: "wide", seed: 5, taps, taps_sha256: tapsDigest(taps), score, stats: result });

describe("scripts/star-catch-audit.ts", () => {
  it("exits 0 on clean rows and 1 naming only the tampered run", () => {
    const clean = audit(["--from-json", file("clean.json", [row("r-1"), row("r-2")])]);
    expect(clean).toMatchObject({ status: 0, out: "star catch audit: 2 checked, 2 match, 0 mismatch" });
    const bad = audit(["--from-json", file("bad.json", [row("r-1"), row("r-2", result.score + 10)])]);
    expect(bad.status).toBe(1);
    expect(bad.out.split("\n")).toEqual([
      `mismatch r-2: score stored ${result.score + 10}, replayed ${result.score}`,
      "star catch audit: 2 checked, 1 match, 1 mismatch",
    ]);
    expect(bad.out).not.toContain(String(taps[0]) + ",");
  }, 30_000);

  it("without the service role it names the two variables it reads and exits 2, writing nothing", () => {
    const r = audit([]);
    expect(r.status).toBe(2);
    expect(r.err).toBe("star catch audit failed: set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (the service role), or pass --from-json");
  }, 30_000);
});
