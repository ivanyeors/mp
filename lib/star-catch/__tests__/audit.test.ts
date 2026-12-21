import { describe, expect, it } from "vitest";
import { auditReport, auditRun, auditRuns, readFinishedRuns, tapsDigest, type FinishedRunRow } from "../audit";
import { replay } from "../round";
import { RULES } from "../rules";
import { aimedTaps } from "./bots";

const SEED = 20261221;

function honest(id: string, seed = SEED, field: "wide" | "tall" = "wide"): FinishedRunRow {
  const taps = aimedTaps(seed, field, { rainbows: true });
  const result = replay(RULES, seed, field, taps)!.result;
  return { id, sim_version: 1, field, seed, taps, taps_sha256: tapsDigest(taps), score: result.score, stats: JSON.parse(JSON.stringify(result)) };
}

describe("auditRun", () => {
  it("an honest run matches, also with the seed and version as Postgres sends bigints and a reordered stats object", () => {
    const row = honest("r1");
    expect(auditRun(row)).toEqual({ kind: "ok" });
    const stats = row.stats as Record<string, unknown>;
    const reordered = Object.fromEntries(Object.keys(stats).reverse().map((k) => [k, stats[k]]));
    expect(auditRun({ ...row, seed: String(SEED), sim_version: "1", score: String(row.score), stats: reordered })).toEqual({ kind: "ok" });
    expect(auditRun(honest("r2", 7, "tall"))).toEqual({ kind: "ok" });
  });

  it("a total raised by 10 is a mismatch that names both totals", () => {
    const row = honest("r1");
    const v = auditRun({ ...row, score: Number(row.score) + 10 });
    expect(v).toEqual({ kind: "mismatch", reasons: [`score stored ${Number(row.score) + 10}, replayed ${row.score}`] });
  });

  it("stats edited by hand are a mismatch naming the fields", () => {
    const row = honest("r1");
    const stats = structuredClone(row.stats) as { caught: { gold: number }; bestCombo: number };
    stats.caught.gold += 1;
    stats.bestCombo += 3;
    expect(auditRun({ ...row, stats })).toEqual({ kind: "mismatch", reasons: ["stats differ in bestCombo, caught"] });
    expect(auditRun({ ...row, stats: null })).toMatchObject({ kind: "mismatch" });
  });

  it("taps edited without their digest, or a digest edited, is a mismatch", () => {
    const row = honest("r1");
    const taps = [...(row.taps as number[])];
    taps[1] += 1;
    expect(auditRun({ ...row, taps })).toEqual({ kind: "mismatch", reasons: ["the stored digest is not the digest of the stored taps"] });
    expect(auditRun({ ...row, taps_sha256: "0".repeat(64) })).toMatchObject({ kind: "mismatch" });
  });

  it("taps that the rules refuse are a mismatch even with a matching digest", () => {
    const row = honest("r1");
    const t = row.taps as number[];
    const swapped = [...t.slice(3, 6), ...t.slice(0, 3), ...t.slice(6)];
    expect(auditRun({ ...row, taps: swapped, taps_sha256: tapsDigest(swapped) })).toEqual({
      kind: "mismatch",
      reasons: ["the stored taps do not replay (a tap the rules refuse)"],
    });
  });

  it.each([
    ["a fractional tap", { taps: [1000.5, 1, 1] }],
    ["taps not in threes", { taps: [1000, 1] }],
    ["taps that are not an array", { taps: { 0: 1 } }],
    ["an unknown field", { field: "square" }],
    ["a seed past 32 bits", { seed: 4294967296 }],
  ])("%s is a mismatch", (_label, patch) => {
    expect(auditRun({ ...honest("r1"), ...patch } as FinishedRunRow).kind).toBe("mismatch");
  });

  it("a sim version the code no longer has is skipped, not judged", () => {
    expect(auditRun({ ...honest("r1"), sim_version: 99, score: 1 })).toEqual({ kind: "skipped", simVersion: 99 });
  });
});

describe("auditRuns and the report", () => {
  it("names exactly the tampered run, counts the skipped ones, and prints no taps, key, email or name", () => {
    const rows = [honest("run-honest"), { ...honest("run-tampered"), score: Number(honest("x").score) + 10 }, { ...honest("run-old"), sim_version: 2 }, { ...honest("run-older"), sim_version: 2 }];
    const summary = auditRuns(rows);
    expect(summary).toMatchObject({ checked: 2, ok: 1 });
    expect(summary.mismatches.map((m) => m.id)).toEqual(["run-tampered"]);
    const lines = auditReport(summary);
    expect(lines).toEqual([
      expect.stringMatching(/^mismatch run-tampered: score stored \d+, replayed \d+$/),
      "star catch audit: 2 checked, 1 match, 1 mismatch; skipped 2 of sim version 2 (no longer in the code)",
    ]);
    expect(lines.join("\n")).not.toMatch(/\[|@/);
  });

  it("all clean: one summary line", () => {
    expect(auditReport(auditRuns([honest("a")]))).toEqual(["star catch audit: 1 checked, 1 match, 0 mismatch"]);
  });
});

describe("readFinishedRuns", () => {
  it("pages through finished runs by id with selects alone", async () => {
    const all = ["a", "b", "c", "d", "e"].map((id) => ({ id, status: "finished" }));
    const used: string[] = [];
    const db = {
      from(table: string) {
        used.push(`from:${table}`);
        let after = "";
        let limit = Infinity;
        const q = {
          select: (cols: string) => (used.push(`select:${cols}`), q),
          eq: (col: string, v: unknown) => (used.push(`eq:${col}=${v}`), q),
          gt: (col: string, v: string) => ((after = v), used.push(`gt:${col}`), q),
          order: (col: string, o: { ascending: boolean }) => (used.push(`order:${col}:${o.ascending}`), q),
          limit: (n: number) => ((limit = n), q),
          then: (resolve: (v: unknown) => void) => resolve({ data: all.filter((r) => r.id > after).slice(0, limit), error: null }),
        };
        return q;
      },
    };
    const rows = await readFinishedRuns(db as never, 2);
    expect(rows.map((r) => r.id)).toEqual(["a", "b", "c", "d", "e"]);
    expect(new Set(used.map((u) => u.split(":")[0]))).toEqual(new Set(["from", "select", "eq", "gt", "order"]));
    expect(used.filter((u) => u.startsWith("from:"))).toEqual(Array(3).fill("from:star_catch_runs"));
    expect(used).toContain("eq:status=finished");
    expect(used.find((u) => u.startsWith("select:"))).not.toMatch(/customer_id|guest_key_hash/);
  });

  it("a read error stops the audit", async () => {
    const q = {
      select: () => q,
      eq: () => q,
      order: () => q,
      limit: () => q,
      then: (resolve: (v: unknown) => void) => resolve({ data: null, error: { message: "permission denied" } }),
    };
    await expect(readFinishedRuns({ from: () => q } as never)).rejects.toThrow("star_catch_runs: permission denied");
  });
});
