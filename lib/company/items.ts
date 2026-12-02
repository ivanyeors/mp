import { NONE, type Severity } from "./report";

export type Confidence = "high" | "medium" | "low";
export type Finding = {
  tldr: string;
  more: string;
  fields: { label: string; value: string }[];
  draft: string | null;
  evidence: string | null;
  confidence: Confidence | null;
  isNew: boolean | null;
};

const FIELD_SPLIT = /\s+\|\s+(?=[A-Za-z][A-Za-z ]{0,30}:(?:\s|$))|\s+[—–]\s+(?=(?:evidence|confidence|new)\b[^:|]{0,25}:)/i;
const FIELD_LABELS: [RegExp, string][] = [
  [/^why/, "Why"],
  [/^what/, "What"],
  [/^how/, "How"],
  [/^who/, "Who"],
  [/^next/, "Next step"],
];
const TLDR_MAX = 160;

export function parseFinding(text: string): Finding {
  const [head, ...parts] = text.split(FIELD_SPLIT);
  const finding: Finding = { tldr: head.trim(), more: "", fields: [], draft: null, evidence: null, confidence: null, isNew: null };
  for (const part of parts) {
    const kv = /^([^:]{1,40}):\s*([\s\S]*)$/.exec(part);
    if (!kv) continue;
    const key = kv[1].trim().toLowerCase();
    const value = kv[2].trim();
    if (key.startsWith("confidence")) finding.confidence = (/\b(high|medium|low)\b/i.exec(value)?.[1].toLowerCase() as Confidence | undefined) ?? null;
    else if (key.startsWith("new")) finding.isNew = /^yes/i.test(value) ? true : /^no/i.test(value) ? false : null;
    else if (!value || NONE.test(value)) continue;
    else if (key.startsWith("evidence")) finding.evidence = value;
    else if (key.startsWith("draft")) finding.draft = value;
    else finding.fields.push({ label: FIELD_LABELS.find(([re]) => re.test(key))?.[1] ?? `${kv[1].trim()[0].toUpperCase()}${kv[1].trim().slice(1)}`, value });
  }
  if (finding.fields.length === 0 && finding.tldr.length > TLDR_MAX) {
    const first = /^([\s\S]{20,}?[.!?])\s+(\S[\s\S]*)$/.exec(finding.tldr);
    if (first) {
      finding.tldr = first[1];
      finding.more = first[2];
    }
  }
  return finding;
}

export type Draft = { type: string | null; title: string; detail: string | null; href: string | null; linkLabel: string | null };

function trailingParens(title: string): [string, string | null] {
  if (!title.endsWith(")")) return [title, null];
  let depth = 0;
  for (let i = title.length - 1; i >= 0; i -= 1) {
    if (title[i] === ")") depth += 1;
    if (title[i] === "(") depth -= 1;
    if (depth === 0) return i > 0 && /\s/.test(title[i - 1]) ? [title.slice(0, i).trim(), title.slice(i + 1, -1).trim()] : [title, null];
  }
  return [title, null];
}

export function parseDraft(text: string): Draft {
  const parts = text.split(/\s+[—–]\s+/).map((p) => p.trim());
  const type = parts.length > 1 && /^[A-Za-z]{2,12}$/.test(parts[0]) ? parts.shift()!.toLowerCase() : null;
  let href: string | null = null;
  let linkLabel: string | null = null;
  const last = parts.at(-1) ?? "";
  const md = /\[([^\]]+)\]\((\S+?)\)/.exec(last);
  const bare = /https?:\/\/\S+/.exec(last);
  if (md) {
    linkLabel = md[1];
    href = /^https?:\/\//i.test(md[2]) ? md[2] : null;
  } else if (bare) href = bare[0];
  else if (parts.length > 1 && last.length <= 30) linkLabel = last;
  if (parts.length > 1 && (href || linkLabel)) parts.pop();
  else if (md || bare) parts[parts.length - 1] = (md ? md[1] : last.replace(bare![0], "")).trim() || "Untitled draft";
  const [title, detail] = trailingParens(parts.join(" — "));
  return { type, title, detail, href, linkLabel };
}

export function driveFileId(href: string | null): string | null {
  if (!href) return null;
  return /(?:drive|docs)\.google\.com\/\S*?\/d\/([A-Za-z0-9_-]+)/.exec(href)?.[1] ?? /(?:drive|docs)\.google\.com\/\S*?[?&]id=([A-Za-z0-9_-]+)/.exec(href)?.[1] ?? null;
}

export function draftRef(agent: string, text: string): string {
  const draft = parseDraft(text);
  return driveFileId(draft.href) ?? draft.href ?? `${agent}:${draft.title.toLowerCase()}`;
}

export type DecisionOption = { key: string; text: string };

export function parseOptions(text: string | undefined): DecisionOption[] {
  const parts = (text ?? "").split(/\s+\/\s+/).map((p) => /^([A-Z])(?:\s*[:.)]\s*(.+))?$/.exec(p.trim()));
  if (parts.length < 2 || parts.some((p) => !p)) return [];
  return parts.map((p) => ({ key: p![1], text: p![2]?.trim() ?? "" }));
}

export function recommendedKey(text: string | undefined): string | null {
  return /^([A-Z])\b/.exec((text ?? "").trim())?.[1] ?? null;
}

export type Note = { severity: Severity | null; text: string; fields: { label: string; value: string }[] };

const NOTE_SPLIT = /\s+[—–]\s+(?=(?:do|deadline|why|fix)\s*:)/i;

export function parseNote(text: string): Note {
  const [head, ...parts] = text.split(NOTE_SPLIT);
  const graded = /^(critical|high|medium|low)\s+[—–]\s+([\s\S]+)$/i.exec(head);
  const fields = parts.flatMap((part) => {
    const kv = /^([a-z]+)\s*:\s*([\s\S]*)$/i.exec(part);
    const value = kv?.[2].trim() ?? "";
    return kv && value && !NONE.test(value) ? [{ label: `${kv[1][0].toUpperCase()}${kv[1].slice(1).toLowerCase()}`, value }] : [];
  });
  return { severity: graded ? (graded[1].toLowerCase() as Severity) : null, text: (graded ? graded[2] : head).trim(), fields };
}
