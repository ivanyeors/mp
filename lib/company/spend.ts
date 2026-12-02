import { parseCsv } from "@/lib/csv";
import type { Output } from "./overview";

export const SPEND_AGENT = "fin";
export const SPEND_TYPES = ["opex", "capex"] as const;
export type SpendType = (typeof SPEND_TYPES)[number];
export type SpendConfidence = "high" | "medium" | "low";

export type SpendRow = {
  month: string;
  type: SpendType;
  category: string;
  item: string;
  supplier: string;
  date: string;
  currency: string;
  amount: string;
  amountSgd: number;
  sourceAgent: string;
  source: string;
  confidence: SpendConfidence;
};

export type SpendLedger = { rows: SpendRow[]; skipped: number };

const SPEND_SLUG = /^spend-(\d{4}-(?:0[1-9]|1[0-2]))$/;
const MAX_MONTHS = 12;
const MAX_CATEGORIES = 8;
const MAX_TEXT = 120;

export function spendFiles(outputs: Output[]): Map<string, Output> {
  const byMonth = new Map<string, Output>();
  for (const o of outputs) {
    if (o.name.agent !== SPEND_AGENT || o.name.kind !== "file" || o.name.ext !== "csv") continue;
    const month = SPEND_SLUG.exec(o.name.slug ?? "")?.[1];
    if (month && !byMonth.has(month)) byMonth.set(month, o);
  }
  return new Map([...byMonth].sort(([a], [b]) => b.localeCompare(a)).slice(0, MAX_MONTHS));
}

function money(cell: string): number | null {
  const text = cell.trim().replace(/,/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

const clipped = (cell: string | undefined) => (cell ?? "").trim().slice(0, MAX_TEXT);

export function parseSpendCsv(text: string, month: string): SpendLedger {
  const [header = [], ...lines] = parseCsv(text);
  const column = new Map(header.map((h, i) => [h.trim().toLowerCase(), i]));
  const cell = (line: string[], name: string) => clipped(line[column.get(name) ?? -1]);
  const rows: SpendRow[] = [];
  let skipped = 0;
  for (const line of lines) {
    const type = SPEND_TYPES.find((t) => t === cell(line, "type").toLowerCase());
    const amountSgd = money(cell(line, "amount_sgd"));
    const category = cell(line, "category");
    if (!type || amountSgd === null || !category || cell(line, "month") !== month) {
      skipped += 1;
      continue;
    }
    const confidence = cell(line, "confidence").toLowerCase();
    rows.push({
      month,
      type,
      category,
      item: cell(line, "item"),
      supplier: cell(line, "supplier"),
      date: cell(line, "date"),
      currency: cell(line, "currency"),
      amount: cell(line, "amount"),
      amountSgd,
      sourceAgent: cell(line, "source_agent"),
      source: cell(line, "source"),
      confidence: confidence === "high" || confidence === "medium" ? confidence : "low",
    });
  }
  return { rows, skipped };
}

const cents = (value: number) => Math.round(value * 100) / 100;
const sum = (rows: SpendRow[]) => cents(rows.reduce((total, r) => total + r.amountSgd, 0));

export type SpendMonth = { month: string; opex: number; capex: number; total: number };

export function spendMonths(rows: SpendRow[]): SpendMonth[] {
  const months = [...new Set(rows.map((r) => r.month))].sort();
  return months.map((month) => {
    const mine = rows.filter((r) => r.month === month);
    const opex = sum(mine.filter((r) => r.type === "opex"));
    const capex = sum(mine.filter((r) => r.type === "capex"));
    return { month, opex, capex, total: cents(opex + capex) };
  });
}

export type SpendStep = {
  key: string;
  label: string;
  kind: SpendType | "subtotal" | "total";
  from: number;
  to: number;
  amount: number;
  before: number | null;
  rows: SpendRow[];
};

type Group = { label: string; rows: SpendRow[] };

function categories(rows: SpendRow[]): Group[] {
  const groups = new Map<string, Group>();
  for (const row of rows) {
    const key = row.category.toLowerCase();
    const group = groups.get(key) ?? { label: row.category, rows: [] };
    group.rows.push(row);
    groups.set(key, group);
  }
  const isOther = (g: Group) => /^other\b/i.test(g.label);
  const ranked = [...groups.values()].sort((a, b) => Number(isOther(a)) - Number(isOther(b)) || sum(b.rows) - sum(a.rows) || a.label.localeCompare(b.label));
  if (ranked.length <= MAX_CATEGORIES) return ranked;
  const kept = ranked.filter((g) => !isOther(g)).slice(0, MAX_CATEGORIES - 1);
  const folded = ranked.filter((g) => !kept.includes(g));
  return [...kept, { label: folded.find(isOther)?.label ?? "Other", rows: folded.flatMap((g) => g.rows) }];
}

export function previousMonth(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return m === 1 ? `${year - 1}-12` : `${year}-${String(m - 1).padStart(2, "0")}`;
}

export function spendWaterfall(rows: SpendRow[], month: string): SpendStep[] {
  const now = rows.filter((r) => r.month === month);
  const earlier = rows.filter((r) => r.month === previousMonth(month));
  const compared = earlier.length > 0;
  const before = (type: SpendType, label?: string) =>
    compared ? sum(earlier.filter((r) => r.type === type && (label === undefined || r.category.toLowerCase() === label.toLowerCase()))) : null;

  const steps: SpendStep[] = [];
  let running = 0;
  for (const type of SPEND_TYPES) {
    const mine = now.filter((r) => r.type === type);
    const groups = categories(mine);
    for (const group of groups) {
      const amount = sum(group.rows);
      const folded = new Set(group.rows.map((r) => r.category.toLowerCase())).size > 1;
      steps.push({
        key: `${type}:${group.label.toLowerCase()}`,
        label: group.label,
        kind: type,
        from: running,
        to: cents(running + amount),
        amount,
        before: folded ? null : before(type, group.label),
        rows: [...group.rows].sort((a, b) => b.amountSgd - a.amountSgd),
      });
      running = cents(running + amount);
    }
    if (type === "opex" && groups.length > 0) {
      steps.push({ key: "subtotal:opex", label: "Opex", kind: "subtotal", from: 0, to: running, amount: running, before: before("opex"), rows: mine });
    }
  }
  if (now.length === 0) return [];
  const total = compared ? cents((before("opex") ?? 0) + (before("capex") ?? 0)) : null;
  steps.push({ key: "total", label: "Total spend", kind: "total", from: 0, to: running, amount: running, before: total, rows: now });
  return steps;
}
