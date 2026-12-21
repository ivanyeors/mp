import type { FieldId } from "../field";
import type { Result } from "../round";

export interface GoldenCase {
  name: string;
  seed: number;
  field: FieldId;
  taps: number[];
  scheduleSha256: string;
  result: Result;
  eventsSha256: string;
}

export interface GoldenFile {
  sim: number;
  sourceSha256: string;
  cases: GoldenCase[];
}

export function changedCases(before: GoldenFile | null, after: GoldenFile): string[] {
  if (!before || before.sim !== after.sim) return [];
  const next = new Map(after.cases.map((c) => [c.name, c]));
  const changed: string[] = [];
  for (const old of before.cases) {
    const now = next.get(old.name);
    if (!now) {
      changed.push(`${old.name} (removed)`);
      continue;
    }
    const parts: string[] = [];
    if (now.seed !== old.seed || now.field !== old.field || JSON.stringify(now.taps) !== JSON.stringify(old.taps)) parts.push("input");
    if (now.scheduleSha256 !== old.scheduleSha256) parts.push("schedule");
    if (JSON.stringify(now.result) !== JSON.stringify(old.result)) parts.push("result");
    if (now.eventsSha256 !== old.eventsSha256) parts.push("events");
    if (parts.length) changed.push(`${old.name} (${parts.join(", ")})`);
  }
  return changed;
}

export function formatGolden(file: GoldenFile): string {
  const head = `{"sim":${JSON.stringify(file.sim)},"sourceSha256":${JSON.stringify(file.sourceSha256)},"cases":[`;
  return `${head}\n${file.cases.map((c) => JSON.stringify(c)).join(",\n")}\n]}\n`;
}
