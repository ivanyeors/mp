import { ExternalLink, File, FileText, Mail, Megaphone, Sheet as SheetIcon, type LucideIcon } from "lucide-react";
import { LinkChip } from "@/components/ui/link-chip";
import { Markdown } from "@/components/ui/markdown";
import { parseCsv } from "@/lib/csv";
import { decisionReply, feedbackItems, feedbackPrompt, itemLabel, reportSections, type FeedbackSource, type ReportItem, type ReportSection, type SectionKind } from "@/lib/company/feedback";
import { draftRef, parseDraft, parseFinding, parseNote, parseOptions, recommendedKey } from "@/lib/company/items";
import { sgDate, type Output } from "@/lib/company/overview";
import { NONE, parseDecision, parseReport, withoutHeader } from "@/lib/company/report";
import type { Agent } from "@/lib/company/roster";
import { linkChip } from "@/lib/link-chip";
import { cn } from "@/lib/utils";
import { Empty, LABEL, Pill } from "./bits";
import { CopyButton } from "./copy-button";
import { DoneButton } from "./done-button";
import { HEALTH, SEVERITY, fmtDay, fmtDayYear } from "./format";

const CSV_ROWS = 200;
const CARD = "rounded-xl border bg-card/60 p-3.5";
const LEAD = "text-[15px] font-semibold leading-6 [&_p]:my-0";
const INLINE = "[&_p]:my-0";
const MORE_FOLDS_AT = 280;

type Ctx = { source: FeedbackSource; agent: string; done: Set<string>; today: string };

function CsvTable({ text }: { text: string }) {
  const [header = [], ...rows] = parseCsv(text);
  return (
    <div className="space-y-1.5">
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="bg-muted/60">
            <tr>{header.map((h, i) => <th key={i} className="whitespace-nowrap border-b px-2.5 py-2 font-medium text-muted-foreground">{h}</th>)}</tr>
          </thead>
          <tbody>
            {rows.slice(0, CSV_ROWS).map((row, r) => (
              <tr key={r} className="border-b last:border-b-0">
                {header.map((_, c) => <td key={c} className="px-2.5 py-1.5 align-top">{row[c] ?? ""}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > CSV_ROWS ? <p className="text-xs text-muted-foreground">First {CSV_ROWS} of {rows.length} rows. Open the file in Drive for the rest.</p> : null}
    </div>
  );
}

function Fields({ fields }: { fields: { label: string; value: string }[] }) {
  if (fields.length === 0) return null;
  return (
    <dl className="mt-3 divide-y rounded-lg border text-sm">
      {fields.map((field) => (
        <div key={field.label} className="grid grid-cols-[5.5rem_1fr] gap-3 px-3 py-2">
          <dt className="text-xs font-medium leading-6 text-muted-foreground">{field.label}</dt>
          <dd className="min-w-0"><Markdown links="chips" className={INLINE}>{field.value}</Markdown></dd>
        </div>
      ))}
    </dl>
  );
}

function FindingCard({ item, ctx }: { item: ReportItem; ctx: Ctx }) {
  const f = parseFinding(item.text);
  return (
    <li className={CARD}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 space-y-1.5">
          {f.isNew !== null || f.confidence ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {f.isNew !== null ? (
                <Pill className={f.isNew ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-muted text-muted-foreground"}>{f.isNew ? "New" : "Carried over"}</Pill>
              ) : null}
              {f.confidence ? <Pill className="bg-muted text-muted-foreground">{f.confidence} confidence</Pill> : null}
            </div>
          ) : null}
          <Markdown links="chips" className={LEAD}>{f.tldr}</Markdown>
        </div>
        <CopyButton text={feedbackPrompt(ctx.source, [{ label: itemLabel("findings"), text: item.text }])} label="Copy this finding, ready to paste to Claude" />
      </div>
      <Fields fields={f.fields} />
      {f.more && f.more.length > MORE_FOLDS_AT ? (
        <details className="group mt-2">
          <summary className="cursor-pointer list-none text-xs font-medium text-primary marker:hidden">
            <span className="mr-1 inline-block transition group-open:rotate-90">›</span>The full finding
          </summary>
          <Markdown links="chips" className="mt-1.5 text-muted-foreground">{f.more}</Markdown>
        </details>
      ) : f.more ? (
        <Markdown links="chips" className="mt-1.5 text-muted-foreground [&_p]:my-0">{f.more}</Markdown>
      ) : null}
      {item.table ? <Markdown links="chips" className="mt-1">{item.table}</Markdown> : null}
      {f.draft || f.evidence ? (
        <div className="mt-3 space-y-1.5 border-t pt-2.5 text-xs">
          {f.draft ? (
            <div className="flex items-start gap-2">
              <span className="w-[4.5rem] shrink-0 font-medium leading-6 text-muted-foreground">Draft</span>
              <Markdown links="chips" className={cn("text-xs", INLINE)}>{f.draft}</Markdown>
            </div>
          ) : null}
          {f.evidence ? (
            <div className="flex items-start gap-2">
              <span className="w-[4.5rem] shrink-0 font-medium leading-6 text-muted-foreground">Evidence</span>
              <Markdown links="chips" className={cn("text-xs text-muted-foreground", INLINE)}>{f.evidence}</Markdown>
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function DecisionCard({ item, ctx }: { item: ReportItem; ctx: Ctx }) {
  const d = parseDecision(item.text);
  const options = parseOptions(d.fields.options);
  const pick = recommendedKey(d.fields.recommend);
  const overdue = d.decideBy !== null && d.decideBy < ctx.today;
  const reversible = d.fields.reversible ?? "";
  const draft = d.fields.draft && !NONE.test(d.fields.draft) ? d.fields.draft : null;
  return (
    <li className={cn(CARD, "space-y-3")}>
      <div className="flex flex-wrap items-center gap-1.5">
        {d.id ? <span className="font-mono text-[11px] text-muted-foreground">{d.id}</span> : null}
        {d.decideBy ? (
          <Pill className={overdue ? "bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100" : "bg-muted text-muted-foreground"}>
            {overdue ? `Overdue · asked by ${fmtDay(d.decideBy)}` : `Decide by ${fmtDay(d.decideBy)}`}
          </Pill>
        ) : null}
        {d.fields.impact ? <Pill className="bg-muted text-muted-foreground">Impact {d.fields.impact}</Pill> : null}
        {/^(yes|no)\b/i.test(reversible) ? <Pill className="bg-muted text-muted-foreground">{/^yes/i.test(reversible) ? "Reversible" : "Not reversible"}</Pill> : null}
      </div>
      <Markdown links="chips" className={LEAD}>{d.question}</Markdown>
      {d.fields.why ? <Markdown links="chips" className={cn("text-muted-foreground", INLINE)}>{d.fields.why}</Markdown> : null}
      {draft ? (
        <div className="flex items-start gap-2 text-xs">
          <span className="shrink-0 font-medium leading-6 text-muted-foreground">Draft</span>
          <Markdown links="chips" className={cn("text-xs", INLINE)}>{draft}</Markdown>
        </div>
      ) : null}
      <div className="space-y-2 border-t pt-3">
        <p className="text-xs text-muted-foreground">
          {options.length ? "Your answer: pick one to copy it, then paste it to Claude." : "Copy the question, add your answer, then paste it to Claude."}
        </p>
        {options.length === 0 && (d.fields.options || d.fields.recommend) ? (
          <p className="text-sm">
            {d.fields.options ? <span>Options: {d.fields.options}. </span> : null}
            {d.fields.recommend ? <span className="font-medium">Recommended: {d.fields.recommend}</span> : null}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {options.map((o) => {
            const answer = o.text ? `${o.key}: ${o.text}` : o.key;
            return (
              <CopyButton
                key={o.key}
                text={decisionReply(ctx.source, item.text, answer)}
                label={`Copy "${answer}" as your answer, ready to paste to Claude`}
                copied={`Answer ${o.key} copied. Paste it to Claude.`}
                className={cn("rounded-xl", o.key === pick && "border-emerald-500/60")}
              >
                <span>
                  <span className="font-semibold">{o.key}</span>
                  {o.text ? ` · ${o.text}` : null}
                  {o.key === pick ? <span className="ml-1.5 text-emerald-700 dark:text-emerald-400">Recommended</span> : null}
                </span>
              </CopyButton>
            );
          })}
          <CopyButton
            text={decisionReply(ctx.source, item.text, null)}
            label="Copy the question with the answer left open, ready to paste to Claude"
            copied="Question copied. Add your answer and paste it to Claude."
            className="rounded-xl"
          >
            {options.length ? "Another answer" : "Copy to reply"}
          </CopyButton>
        </div>
      </div>
    </li>
  );
}

const DRAFT_ICON: Record<string, LucideIcon> = { email: Mail, doc: FileText, csv: SheetIcon, post: Megaphone };
const plural = (n: number, type: string) => `${n} ${type}${n === 1 || type === "csv" ? "" : "s"}`;

function DraftsTable({ items, ctx }: { items: ReportItem[]; ctx: Ctx }) {
  const rows = items.map((item) => ({ draft: parseDraft(item.text), ref: draftRef(ctx.agent, item.text) }));
  const open = rows.filter((r) => !ctx.done.has(r.ref));
  const closed = rows.filter((r) => ctx.done.has(r.ref));
  const counts = new Map<string, number>();
  for (const r of open) counts.set(r.draft.type ?? "draft", (counts.get(r.draft.type ?? "draft") ?? 0) + 1);
  return (
    <div className="space-y-2">
      {open.length ? (
        <>
          <p className="text-xs text-muted-foreground">{[...counts].map(([type, n]) => plural(n, type)).join(" · ")} to review. Nothing is sent until you send it.</p>
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="bg-muted/60 text-xs text-muted-foreground">
                <tr>
                  <th className="border-b px-3 py-2 font-medium">Type</th>
                  <th className="border-b px-3 py-2 font-medium">Draft</th>
                  <th className="border-b px-3 py-2 text-right font-medium max-sm:hidden">Action</th>
                </tr>
              </thead>
              <tbody>
                {open.map(({ draft, ref }) => {
                  const Icon = DRAFT_ICON[draft.type ?? ""] ?? File;
                  const gmail = draft.href !== null && linkChip(draft.href, "").kind === "gmail";
                  const actions = (
                    <>
                      {draft.href && gmail ? (
                        <a href={draft.href} target="_blank" rel="noopener noreferrer" className="inline-flex h-7 items-center gap-1 rounded-full bg-primary px-2.5 text-xs font-medium text-primary-foreground transition hover:opacity-90">
                          Review &amp; send <ExternalLink className="size-3" aria-hidden="true" />
                        </a>
                      ) : draft.href ? (
                        <LinkChip href={draft.href} label={draft.type === "doc" ? "Open doc" : draft.type === "csv" ? "Open file" : "Open"} className="h-7 text-xs" />
                      ) : draft.linkLabel ? (
                        <span className="text-xs text-muted-foreground">{draft.linkLabel}</span>
                      ) : null}
                      <DoneButton itemRef={ref} agent={ctx.agent} done={false} what={`"${draft.title}"`} showLabel />
                    </>
                  );
                  return (
                    <tr key={ref} className="border-b last:border-b-0">
                      <td className="w-px whitespace-nowrap px-3 py-2.5 align-top">
                        <span className="inline-flex items-center gap-1.5 text-xs leading-6 text-muted-foreground">
                          <Icon className="size-3.5" aria-hidden="true" />
                          <span className="capitalize max-sm:sr-only">{draft.type ?? "draft"}</span>
                        </span>
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <Markdown links="chips" className={cn("font-medium", INLINE)}>{draft.title}</Markdown>
                        {draft.detail ? <Markdown links="chips" className={cn("text-xs text-muted-foreground", INLINE)}>{draft.detail}</Markdown> : null}
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 sm:hidden">{actions}</div>
                      </td>
                      <td className="w-px whitespace-nowrap px-3 py-2 align-top max-sm:hidden">
                        <div className="flex items-center justify-end gap-1">{actions}</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">Every draft in this report is marked done.</p>
      )}
      {closed.length ? (
        <details className="group text-xs">
          <summary className="cursor-pointer list-none font-medium text-muted-foreground marker:hidden">
            <span className="mr-1 inline-block transition group-open:rotate-90">›</span>Done · {closed.length}
          </summary>
          <ul className="mt-1 space-y-0.5">
            {closed.map(({ draft, ref }) => (
              <li key={ref} className="flex items-center gap-2 text-muted-foreground">
                <span className="min-w-0 flex-1 truncate line-through">{draft.title}</span>
                <DoneButton itemRef={ref} agent={ctx.agent} done what={`"${draft.title}"`} />
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

function Items({ kind, items, ctx }: { kind: SectionKind; items: ReportItem[]; ctx: Ctx }) {
  if (kind === "drafts") return <DraftsTable items={items} ctx={ctx} />;
  if (kind === "findings") return <ul className="space-y-2">{items.map((item, i) => <FindingCard key={i} item={item} ctx={ctx} />)}</ul>;
  if (kind === "decisions") return <ul className="space-y-2">{items.map((item, i) => <DecisionCard key={i} item={item} ctx={ctx} />)}</ul>;
  return (
    <ul className="space-y-2">
      {items.map((item, i) => {
        const note = parseNote(item.text);
        return (
          <li key={i} className={CARD}>
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1 space-y-1.5">
                {note.severity ? <Pill className={cn("capitalize", SEVERITY[note.severity])}>{note.severity}</Pill> : null}
                <Markdown links="chips" className={cn(note.fields.length ? "font-medium" : undefined, INLINE)}>{note.text}</Markdown>
              </div>
              <CopyButton text={feedbackPrompt(ctx.source, [{ label: itemLabel(kind), text: item.text }])} label={`Copy this ${itemLabel(kind).toLowerCase()}, ready to paste to Claude`} />
            </div>
            <Fields fields={note.fields} />
          </li>
        );
      })}
    </ul>
  );
}

function Section({ section, ctx }: { section: ReportSection; ctx: Ctx }) {
  if (!section.heading && section.blocks.every((b) => b.kind === "markdown" && !b.text.trim())) return null;
  return (
    <section className="space-y-2">
      {section.heading ? <h2 className="border-b pb-1.5 text-base font-semibold tracking-tight">{section.heading.replace(/\s*\(max \d+\)\s*$/i, "")}</h2> : null}
      {section.blocks.map((block, b) =>
        block.kind === "markdown" ? (
          block.text.trim() ? <Markdown key={b} links="chips">{block.text}</Markdown> : null
        ) : (
          <Items key={b} kind={section.kind!} items={block.items} ctx={ctx} />
        ),
      )}
    </section>
  );
}

const hasItems = (s: ReportSection) => s.blocks.some((b) => b.kind === "items");

export function ReportView({ agent, output, content, done }: { agent: Agent; output: Output; content: string | null; done: Set<string> }) {
  const isCsv = output.name.ext === "csv" || output.file.mimeType === "text/csv" || output.file.mimeType.endsWith(".spreadsheet");
  const report = content && !isCsv ? parseReport(content) : null;
  const sections = content && !isCsv ? reportSections(report?.headline ? withoutHeader(content) : content) : [];
  const items = feedbackItems(sections);
  const ctx: Ctx = {
    agent: agent.id,
    done,
    today: sgDate(new Date()),
    source: {
      agentName: agent.name,
      agentId: agent.id,
      agentFile: agent.file.path,
      fileName: output.file.name,
      date: output.name.date,
      link: output.file.webViewLink ?? null,
      headline: report?.headline ?? null,
    },
  };
  const yours = sections.filter((s) => (s.kind === "decisions" || s.kind === "drafts") && hasItems(s));
  const rest = sections.filter((s) => !yours.includes(s));
  return (
    <article aria-label={output.file.name} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          {isCsv ? <SheetIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
          <span className="truncate font-mono">{output.file.name}</span>
          <span className="shrink-0">· {fmtDayYear(output.name.date)}</span>
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {items.length ? (
            <CopyButton text={feedbackPrompt(ctx.source, items)} label={`Copy all ${items.length} findings, decisions, alerts and data gaps, ready to paste to Claude`} copied="Copied. Paste it to Claude.">
              Copy all {items.length} for Claude
            </CopyButton>
          ) : null}
          {output.file.webViewLink ? (
            <a href={output.file.webViewLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
              Open in Drive <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          ) : null}
        </div>
      </div>
      {report?.headline ? (
        <div className="relative overflow-hidden rounded-2xl border bg-gradient-to-br from-muted/80 via-muted/30 to-transparent p-4">
          {report.status ? (
            <Pill className={cn("mb-2 bg-background ring-1 ring-border", HEALTH[report.tone === "unknown" ? "none" : report.tone].text)}>{report.status}</Pill>
          ) : null}
          <p className="text-[17px] font-medium leading-7 tracking-tight">{report.headline}</p>
        </div>
      ) : null}
      {content === null ? (
        <Empty>This file could not be read from Google Drive. Open it in Drive instead.</Empty>
      ) : isCsv ? (
        <CsvTable text={content} />
      ) : (
        <div className="space-y-6 pt-2">
          {yours.length ? (
            <div className="space-y-5 rounded-2xl border border-foreground/15 bg-muted/30 p-4">
              <p className={LABEL}>Waiting on you</p>
              {yours.map((section, i) => <Section key={i} section={section} ctx={ctx} />)}
            </div>
          ) : null}
          {rest.map((section, i) => <Section key={i} section={section} ctx={ctx} />)}
        </div>
      )}
    </article>
  );
}
