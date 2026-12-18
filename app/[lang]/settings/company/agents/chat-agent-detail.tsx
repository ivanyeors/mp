import Link from "next/link";
import matter from "gray-matter";
import { ArrowLeft, CircleAlert } from "lucide-react";
import { Markdown } from "@/components/ui/markdown";
import type { Locale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";
import { canSee, chatAgentFile, discardsByRule, figuresFor, flagFigureName, routerFlagsRaised, totalOf, twoPartFigures, type MonthFigures } from "@/lib/support/chat-agents";
import { CHECKER_RULES, type CheckerRuleId } from "@/lib/support/chat-checker";
import type { ChatHarness } from "@/lib/support/chat-experts";
import { FLAG_PRIORITY, type FlagId } from "@/lib/support/chat-fixed-replies";
import { HANDOFF_REASON_LABEL } from "@/lib/support/chat-notices";
import { ROUTER_MAX_MESSAGES } from "@/lib/support/chat-router";
import type { HandoffReason } from "@/lib/support/chat";
import { THEME_MIN_CUSTOMERS, type ThemeMonth } from "@/lib/support/chat-themes";
import type { TopicMonth } from "@/lib/support/chat-topic-months";
import { cn } from "@/lib/utils";
import { Empty, LABEL, PANEL, Pill } from "./bits";
import { OtherQuestionsGrouped } from "./chat-themes";
import { TopicsSection } from "./chat-topics";
import { monthsNewestFirst, pickMonth } from "./month-switcher";
import { CopyButton } from "./copy-button";
import { chatAgentPath, fmtMonth } from "./format";
import { FixedReply } from "./website-chat";

type Harness = Extract<ChatHarness, { ok: true }>;
type Column = { label: string; value: (m: MonthFigures) => number };

const n = (v: number) => v.toLocaleString("en-SG");

const THEMES_ANCHOR = "themes";

const flagName = (id: FlagId) => `${id[0].toUpperCase()}${id.slice(1).replaceAll("_", " ")}`;

function columnsFor(id: string): Column[] {
  const of = (m: MonthFigures, name: string) => (m.figures ? figuresFor(m.figures, name) : null);
  if (id === "flags") return FLAG_PRIORITY.map((flag) => ({ label: flagName(flag), value: (m) => of(m, flagFigureName(flag))?.replies ?? 0 }));
  if (id === "composer")
    return [
      { label: "Two-part replies", value: (m) => (m.figures ? twoPartFigures(m.figures).replies : 0) },
      { label: "Sent as the two answers", value: (m) => (m.figures ? twoPartFigures(m.figures).fellBack : 0) },
    ];
  if (id === "router")
    return [
      { label: "Clarify line sent", value: (m) => of(m, flagFigureName("clarify"))?.replies ?? 0 },
      { label: "Flags raised", value: (m) => (m.figures ? routerFlagsRaised(m.figures) : 0) },
    ];
  return [
    { label: "Replies", value: (m) => of(m, id)?.replies ?? 0 },
    { label: "Handoffs", value: (m) => totalOf(of(m, id)?.handoffs ?? {}) },
    { label: "Discarded", value: (m) => totalOf(of(m, id)?.discards ?? {}) },
  ];
}

function ByMonth({ id, months }: { id: string; months: MonthFigures[] }) {
  const columns = columnsFor(id);
  return (
    <section className={cn(PANEL, "overflow-x-auto p-4")}>
      <h2 className={cn(LABEL, "mb-2")}>{id === "flags" ? "Fixed reply sent, by month" : "By month"}</h2>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th scope="col" className="py-1 pr-3 font-medium">Month</th>
            {columns.map((c) => (
              <th key={c.label} scope="col" className="py-1 pr-3 text-right font-medium">{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {months.map((m) => (
            <tr key={m.month} className="border-t">
              <th scope="row" className="whitespace-nowrap py-1.5 pr-3 text-left font-normal">{fmtMonth(m.month)}</th>
              {m.figures ? (
                columns.map((c) => (
                  <td key={c.label} className="py-1.5 pr-3 text-right tabular-nums">{n(c.value(m))}</td>
                ))
              ) : (
                <td colSpan={columns.length} className="py-1.5 pr-3 text-right text-xs text-muted-foreground">Could not be read</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Breakdown({ title, rows, empty }: { title: string; rows: [string, number][]; empty: string }) {
  return (
    <section className={cn(PANEL, "p-4")}>
      <h2 className={cn(LABEL, "mb-2")}>{title}</h2>
      {rows.length ? (
        <ul className="space-y-1 text-sm">
          {rows.map(([label, count]) => (
            <li key={label} className="flex justify-between gap-3">
              <span>{label}</span>
              <span className="tabular-nums">{n(count)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">{empty}</p>
      )}
    </section>
  );
}

const RULE_TEXT = Object.fromEntries(CHECKER_RULES.map((r) => [r.id, r.id.replaceAll("_", " ")])) as Record<CheckerRuleId, string>;

function ExpertBreakdowns({ id, current }: { id: string; current: MonthFigures }) {
  if (!current.figures) return null;
  const f = figuresFor(current.figures, id);
  const handoffs = (Object.entries(f.handoffs) as [HandoffReason, number][]).map(([r, c]): [string, number] => [HANDOFF_REASON_LABEL[r], c]);
  const discards = (Object.entries(discardsByRule([f])) as [CheckerRuleId, number][]).map(([r, c]): [string, number] => [RULE_TEXT[r], c]);
  return (
    <div className="space-y-4">
      <Breakdown title={`Handoffs by reason, ${fmtMonth(current.month)}`} rows={handoffs} empty="No Handoffs this month." />
      <Breakdown title={`Checker discards by rule, ${fmtMonth(current.month)}`} rows={discards} empty="Nothing discarded this month." />
    </div>
  );
}

function MarkedReplies({ id, current }: { id: string; current: MonthFigures }) {
  const f = current.figures ? figuresFor(current.figures, id) : null;
  return (
    <section className={cn(PANEL, "p-4")}>
      <h2 className={cn(LABEL, "mb-2")}>Marked replies, {fmtMonth(current.month)}</h2>
      {f ? (
        <ul className="space-y-1 text-sm">
          <li className="flex justify-between gap-3">
            <span>Marked unhelpful by the customer</span>
            <span className="tabular-nums">{n(f.unhelpful)}</span>
          </li>
          <li className="flex justify-between gap-3">
            <span>Marked wrong by the team</span>
            <span className="tabular-nums">{n(f.wrong)}</span>
          </li>
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">This month&apos;s figures could not be read.</p>
      )}
      <p className="mt-2 text-xs text-muted-foreground">The replies themselves are in Monday&apos;s sample in the team&apos;s Telegram group.</p>
    </section>
  );
}

function themesModel(source: string | null): string {
  const model: unknown = source ? matter(source).data.model : null;
  return typeof model === "string" ? model : "not set";
}

function Header({ harness, id, source }: { harness: Harness; id: string; source: string | null }) {
  const expert = harness.experts.find((e) => e.id === id);
  if (id === "router")
    return (
      <>
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Router</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">Reads the last {ROUTER_MAX_MESSAGES} messages of the chat, never a customer record, and sends each question to an Expert, two at most, raises a Flag, or asks the customer to say more. Model: {harness.router.model}.</p>
      </>
    );
  if (id === "flags")
    return (
      <>
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Flags and Fixed replies</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Each Flag sends its reply word for word and hands the chat to the team. No model writes it. The Router raises a Flag; an Expert can also send the privacy or language reply when it hands off, and the Checker sends the health reply when an answer makes a medical claim.
        </p>
      </>
    );
  if (id === "composer")
    return (
      <>
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Composer</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Merges the two checked answers to a two-part message into one reply, in the order asked. It sees only those two answers and the customer&apos;s message, never a customer record or the knowledge. It may use only the two answers&apos; words and a few joining words, and drop no negation: any other word and the Checker sends the two answers as they are. Model: {harness.composer.model}.
        </p>
      </>
    );
  if (id === "themes")
    return (
      <>
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Themes</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Once a month, groups the questions the Router tagged Other. It is sent only the numbered one-sentence questions, written without personal details, never a chat, a customer record or an email. A theme is kept only when at least {THEME_MIN_CUSTOMERS} different customers asked it. Nothing is grouped while AI replies are off. Model: {themesModel(source)}.
        </p>
      </>
    );
  if (id === "shared")
    return (
      <>
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Rules every Expert follows</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">Every Expert&apos;s request starts with these rules, then the Expert&apos;s own instructions.</p>
      </>
    );
  if (!expert) return null;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{expert.name}</h1>
        <Pill className={expert.status === "Live" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-muted text-muted-foreground"}>{expert.status}</Pill>
      </div>
      <div className="grid gap-4 pt-2 sm:grid-cols-3">
        {[
          ["Answers", expert.answers],
          ["Hands off", expert.hands_off],
          ["Can see", canSee(expert)],
        ].map(([title, items]) => (
          <div key={title as string}>
            <p className="text-xs font-medium text-muted-foreground">{title}</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-sm leading-5">
              {(items as string[]).map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </>
  );
}

function instructionsOf(harness: Harness, id: string, source: string | null): string {
  if (id === "router") return harness.router.body;
  if (id === "flags" || id === "composer" || id === "themes") return source ? matter(source).content.trim() : "";
  if (id === "shared") return harness.shared.body;
  return harness.experts.find((e) => e.id === id)?.body ?? "";
}

function FileText({ title, file, source, body, note }: { title: string; file: string; source: string | null; body: string; note: string }) {
  return (
    <section className="rounded-2xl border bg-muted/20">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
        <h2 className="text-sm font-medium">
          {title} <span className="ml-1 font-mono text-[11px] font-normal text-muted-foreground">{file}</span>
        </h2>
        {source ? <CopyButton text={source} label={`Copy ${file}`} copied="Copied the file">Copy</CopyButton> : null}
      </div>
      <div className="px-4 py-3">
        <Markdown>{body}</Markdown>
      </div>
      <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">
        To change this, edit <span className="font-mono text-foreground">{file}</span>. {note}
      </p>
    </section>
  );
}

export function ChatAgentDetail({
  harness,
  id,
  source,
  sharedSource = null,
  months,
  topicMonths = [],
  themeMonths = [],
  month,
  locale,
}: {
  harness: ChatHarness;
  id: string;
  source: string | null;
  sharedSource?: string | null;
  months: MonthFigures[];
  topicMonths?: TopicMonth[] | null;
  themeMonths?: ThemeMonth[] | null;
  month?: string | string[];
  locale: Locale;
}) {
  const file = `company/chat/${chatAgentFile(id)}`;
  const back = (
    <Link href={withLocale("/settings/company/agents#website-chat-title", locale)} className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition hover:text-foreground">
      <ArrowLeft className="h-3 w-3" aria-hidden="true" /> Website chat
    </Link>
  );
  if (!harness.ok)
    return (
      <div className="space-y-4">
        {back}
        <div role="alert" className="flex gap-3 rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-950 dark:border-red-900 dark:bg-red-950/40 dark:text-red-100">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0 space-y-1">
            <p className="font-medium">AI replies are off until these are fixed. Every chat goes to the team.</p>
            <ul className="list-disc space-y-0.5 pl-4 font-mono text-xs [overflow-wrap:anywhere]">
              {harness.problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        </div>
        {source ? <pre className="overflow-x-auto whitespace-pre-wrap rounded-2xl border bg-muted/20 p-4 text-xs">{source}</pre> : <Empty>{file} could not be read.</Empty>}
      </div>
    );
  const current = months[0];
  const isExpert = id !== "router" && id !== "flags" && id !== "shared" && id !== "composer" && id !== "themes";
  const noFigures = id === "shared" || id === "themes";
  return (
    <div className="space-y-6">
      <header className="space-y-2 rounded-3xl border bg-gradient-to-br from-muted/80 via-muted/30 to-background px-5 py-5 md:px-7">
        {back}
        <Header harness={harness} id={id} source={source} />
      </header>

      <div className={cn("grid gap-6", !noFigures && "lg:grid-cols-[minmax(0,1fr)_22rem]")}>
        <div className="min-w-0 space-y-4">
          {id === "flags" ? (
            <ul className="space-y-3">
              {FLAG_PRIORITY.map((flag) => (
                <li key={flag} className={cn(PANEL, "space-y-1.5 p-4")}>
                  <p className="text-sm font-medium">
                    <span aria-hidden="true">{harness.flags[flag].head}</span> {harness.flags[flag].meaning}
                  </p>
                  <FixedReply reply={harness.flags[flag].reply} approved={harness.flags[flag].approved} />
                  <p className="text-xs text-muted-foreground">Raised when the customer {harness.flags[flag].when}</p>
                </li>
              ))}
              {Object.values(harness.lines).map((line) => (
                <li key={line.id} className={cn(PANEL, "space-y-1.5 border-dashed p-4")}>
                  <p className="text-sm font-medium">{line.meaning}</p>
                  <FixedReply reply={line.reply} approved={line.approved} />
                </li>
              ))}
            </ul>
          ) : null}
          {isExpert ? (
            <FileText
              title="Rules every Expert follows"
              file={`company/chat/${chatAgentFile("shared")}`}
              source={sharedSource}
              body={harness.shared.body}
              note="The change is tested against every Expert's questions before it goes out."
            />
          ) : null}
          <FileText
            title={isExpert ? "Its own instructions" : "Its instructions"}
            file={file}
            source={source}
            body={instructionsOf(harness, id, source)}
            note={
              isExpert
                ? "The change is tested against this Expert's questions before it goes out."
                : id === "shared"
                  ? "The change is tested against every Expert's questions before it goes out."
                  : id === "themes"
                    ? "AI replies do not read this file, so a problem in it never turns them off; the monthly grouping does not run until it is fixed."
                    : id === "composer"
                    ? "The reply format from company/chat/shared.md follows it in the Composer's request. The change is tested against the two-part questions before it goes out."
                    : "The change is tested against the chat's guardrail questions before it goes out."
            }
          />
        </div>
        {noFigures ? null : (
          <aside aria-label="Figures" className="min-w-0 space-y-4">
            <ByMonth id={id} months={months} />
            {isExpert && current ? <ExpertBreakdowns id={id} current={current} /> : null}
            {isExpert && current ? <MarkedReplies id={id} current={current} /> : null}
          </aside>
        )}
      </div>
      {id === "router" ? <TopicsSection months={topicMonths} themeMonths={themeMonths} themesHref={withLocale(chatAgentPath("themes"), locale)} month={month} path={withLocale(chatAgentPath("router"), locale)} /> : null}
      {id === "themes" ? (
        <section id={THEMES_ANCHOR} aria-labelledby="other-questions-grouped" className={cn(PANEL, "scroll-mt-4 p-4")}>
          <OtherQuestionsGrouped
            months={themeMonths}
            month={pickMonth(monthsNewestFirst(themeMonths), month)}
            switcher={{ path: withLocale(chatAgentPath("themes"), locale), anchor: THEMES_ANCHOR }}
          />
        </section>
      ) : null}
    </div>
  );
}
