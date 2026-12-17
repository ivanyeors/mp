import { escapeHtml } from "./html";
import { linkHtml } from "./components";
import { absoluteTarget, BOLD, NAMED_LINK } from "@/lib/support/ai-reply-text";

function inlineHtml(text: string, origin: string): string {
  let out = "";
  let last = 0;
  for (const m of text.matchAll(NAMED_LINK)) {
    out += boldHtml(text.slice(last, m.index));
    out += linkHtml({ href: absoluteTarget(m[2], origin), labelHtml: boldHtml(m[1]) });
    last = m.index + m[0].length;
  }
  return out + boldHtml(text.slice(last));
}

function boldHtml(text: string): string {
  let out = "";
  let last = 0;
  for (const m of text.matchAll(BOLD)) {
    out += escapeHtml(text.slice(last, m.index));
    out += `<strong>${escapeHtml(m[1] ?? m[2] ?? "")}</strong>`;
    last = m.index + m[0].length;
  }
  return out + escapeHtml(text.slice(last));
}

type Block = { kind: "p"; lines: string[] } | { kind: "ul" | "ol"; items: string[] };

const BULLET = /^\s*[-*]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;

function blocks(text: string): Block[] {
  const out: Block[] = [];
  for (const line of text.replace(/\r\n/g, "\n").split("\n")) {
    const last = out.at(-1);
    const bullet = BULLET.exec(line);
    const numbered = bullet ? null : NUMBERED.exec(line);
    if (!line.trim()) {
      out.push({ kind: "p", lines: [] });
    } else if (bullet || numbered) {
      const kind = bullet ? "ul" : "ol";
      const item = (bullet ?? numbered)![1];
      if (last?.kind === kind) last.items.push(item);
      else out.push({ kind, items: [item] });
    } else if (last?.kind === "p") {
      last.lines.push(line.trim());
    } else {
      out.push({ kind: "p", lines: [line.trim()] });
    }
  }
  return out.filter((b) => (b.kind === "p" ? b.lines.length > 0 : b.items.length > 0));
}

export function aiReplyEmailHtml(text: string, origin: string): string {
  return blocks(text)
    .map((b) =>
      b.kind === "p"
        ? `<p style="margin:0 0 8px">${b.lines.map((l) => inlineHtml(l, origin)).join("<br />")}</p>`
        : `<${b.kind} style="margin:0 0 8px;padding-left:20px">${b.items.map((i) => `<li>${inlineHtml(i, origin)}</li>`).join("")}</${b.kind}>`,
    )
    .join("");
}
