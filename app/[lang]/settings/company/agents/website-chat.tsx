import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowUpRight, CircleAlert } from "lucide-react";
import type { ChatAiSettings } from "@/lib/ai/chat-settings";
import type { Locale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";
import { canSee, discardsByRule, figuresFor, flagFigureName, routerFlagsRaised, totalOf, twoPartFigures } from "@/lib/support/chat-agents";
import { CHECKER_RULES } from "@/lib/support/chat-checker";
import type { ChatExpert, ChatHarness } from "@/lib/support/chat-experts";
import type { ChatExpertFigures } from "@/lib/support/chat-figures";
import { FIXED_REPLIES, FLAG_PRIORITY } from "@/lib/support/chat-fixed-replies";
import { GATE_RULES } from "@/lib/support/chat-gate";
import { HANDOFF_REASON_LABEL } from "@/lib/support/chat-notices";
import { ROUTER_MAX_MESSAGES } from "@/lib/support/chat-router";
import type { TopicMonth } from "@/lib/support/chat-topic-months";
import { cn } from "@/lib/utils";
import { LABEL, PANEL, Pill, SectionHead } from "./bits";
import { AskedAbout } from "./chat-topics";
import { chatAgentPath, fmtMonth } from "./format";

type Harness = Extract<ChatHarness, { ok: true }>;
type Figures = ChatExpertFigures[] | null;

const WIDE = "md:col-span-2 xl:col-span-3";

const n = (v: number) => v.toLocaleString("en-SG");
const plural = (v: number, one: string, many: string) => `${n(v)} ${v === 1 ? one : many}`;

function Step({
  step,
  title,
  children,
  href,
  className,
  status,
  link = "Read its file and figures",
}: {
  step: string;
  title: string;
  children: ReactNode;
  href?: string;
  className?: string;
  status?: ReactNode;
  link?: string;
}) {
  return (
    <li className={cn(PANEL, "flex min-w-0 flex-col gap-3 p-4", className)}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className={LABEL}>{step}</p>
          <h3 className="text-base font-semibold leading-6">{title}</h3>
        </div>
        {status}
      </div>
      {children}
      {href ? (
        <Link href={href} className="mt-auto inline-flex items-center gap-1 self-start rounded text-xs font-medium underline decoration-foreground/25 underline-offset-4 transition hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {link} <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
        </Link>
      ) : null}
    </li>
  );
}

function List({ title, items }: { title: string; items: readonly string[] }) {
  return (
    <div>
      <p className="text-xs font-medium text-muted-foreground">{title}</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-sm leading-5">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

function Rules({ rules }: { rules: readonly { id: string; title: string; description: string }[] }) {
  return (
    <ul className="gap-6 space-y-2 lg:columns-2 xl:columns-3">
      {rules.map((r) => (
        <li key={r.id} className="break-inside-avoid text-sm leading-5">
          <span className="font-medium">{r.title}.</span> <span className="text-muted-foreground">{r.description}</span>
        </li>
      ))}
    </ul>
  );
}

function ExpertFigures({ figures, name }: { figures: Figures; name: string }) {
  if (!figures) return <p className="text-xs text-muted-foreground">This month&apos;s figures could not be read.</p>;
  const f = figuresFor(figures, name);
  const handed = Object.entries(f.handoffs) as [keyof typeof HANDOFF_REASON_LABEL, number][];
  const discarded = totalOf(f.discards);
  return (
    <dl className="grid grid-cols-3 gap-2 rounded-xl bg-muted/50 p-2 text-center">
      <div>
        <dt className="text-[11px] text-muted-foreground">Replies</dt>
        <dd className="text-lg font-semibold tabular-nums">{n(f.replies)}</dd>
      </div>
      <div title={handed.map(([r, c]) => `${c} ${HANDOFF_REASON_LABEL[r]}`).join(", ") || undefined}>
        <dt className="text-[11px] text-muted-foreground">Handoffs</dt>
        <dd className="text-lg font-semibold tabular-nums">{n(totalOf(f.handoffs))}</dd>
      </div>
      <div>
        <dt className="text-[11px] text-muted-foreground">Discarded</dt>
        <dd className="text-lg font-semibold tabular-nums">{n(discarded)}</dd>
      </div>
    </dl>
  );
}

function ExpertCard({ expert, figures, step, href }: { expert: ChatExpert; figures: Figures; step: string; href: string }) {
  return (
    <Step
      step={step}
      title={expert.name}
      href={href}
      status={<Pill className={expert.status === "Live" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-muted text-muted-foreground"}>{expert.status}</Pill>}
    >
      <List title="Answers" items={expert.answers} />
      <List title="Hands off" items={expert.hands_off} />
      <List title="Can see" items={canSee(expert)} />
      <ExpertFigures figures={figures} name={expert.id} />
    </Step>
  );
}

function ComposerFigures({ figures }: { figures: Figures }) {
  if (!figures) return <p className="text-xs text-muted-foreground">This month&apos;s figures could not be read.</p>;
  const two = twoPartFigures(figures);
  return (
    <dl className="grid grid-cols-2 gap-2 rounded-xl bg-muted/50 p-2 text-center">
      <div>
        <dt className="text-[11px] text-muted-foreground">Two-part replies</dt>
        <dd className="text-lg font-semibold tabular-nums">{n(two.replies)}</dd>
      </div>
      <div title={`${plural(two.fellBack, "reply", "replies")} sent as the two answers`}>
        <dt className="text-[11px] text-muted-foreground">Sent as the two answers</dt>
        <dd className="text-lg font-semibold tabular-nums">{two.sharePercent === null ? "–" : `${two.sharePercent}%`}</dd>
      </div>
    </dl>
  );
}

export function FixedReply({ reply, approved }: { reply: string; approved: boolean }) {
  return (
    <div className="space-y-1">
      <blockquote className="border-l-2 border-foreground/20 pl-3 text-sm leading-5">{reply}</blockquote>
      {approved ? null : <Pill className="bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200">Not approved yet: sent to Test emails only</Pill>}
    </div>
  );
}

function FlagsCard({ harness, figures, href }: { harness: Harness; figures: Figures; href: string }) {
  const sent = (id: Parameters<typeof flagFigureName>[0]) => (figures ? plural(figuresFor(figures, flagFigureName(id)).replies, "time", "times") : "not read");
  return (
    <Step step="Flags" title="Fixed replies" href={href} className={WIDE}>
      <p className="text-sm text-muted-foreground">
        A Flag sends its reply below word for word and hands the chat to the team. No model writes it. The Router raises a Flag; an Expert can also send the privacy or language reply when it hands off, and the Checker sends the health reply when an answer makes a medical claim.
      </p>
      <ul className="grid gap-3 lg:grid-cols-2">
        {FLAG_PRIORITY.map((id) => {
          const flag = harness.flags[id];
          return (
            <li key={id} className="space-y-1.5 rounded-xl border p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-medium">
                  <span aria-hidden="true">{flag.head}</span> {flag.meaning}
                </p>
                <span className="whitespace-nowrap text-xs text-muted-foreground">Fixed reply sent {sent(id)} this month</span>
              </div>
              <FixedReply reply={flag.reply} approved={flag.approved} />
              <p className="text-xs text-muted-foreground">Handoff reason: {HANDOFF_REASON_LABEL[flag.reason]}</p>
            </li>
          );
        })}
        {Object.values(harness.lines).map((line) => (
          <li key={line.id} className="space-y-1.5 rounded-xl border border-dashed p-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm font-medium">{line.meaning}</p>
              {line.id === "clarify" ? <span className="whitespace-nowrap text-xs text-muted-foreground">Sent {sent(line.id)} this month</span> : null}
            </div>
            <FixedReply reply={line.reply} approved={line.approved} />
            <p className="text-xs text-muted-foreground">No Handoff</p>
          </li>
        ))}
        <li className="space-y-1.5 rounded-xl border border-dashed p-3">
          <p className="text-sm font-medium">The chat cannot see an order the customer names. Written in code, not in flags.md.</p>
          <FixedReply reply={FIXED_REPLIES.order_check} approved />
          <p className="text-xs text-muted-foreground">Handoff reason: {HANDOFF_REASON_LABEL.order_check}</p>
        </li>
      </ul>
    </Step>
  );
}

export function WebsiteChat({
  harness,
  figures,
  settings,
  month,
  locale,
  topicMonths = [],
}: {
  harness: ChatHarness;
  figures: Figures;
  settings: { values: ChatAiSettings; read: boolean };
  month: string;
  locale: Locale;
  topicMonths?: TopicMonth[] | null;
}) {
  const path = (id: string) => withLocale(chatAgentPath(id), locale);
  const gate = GATE_RULES.map((r) => ({ id: r.id, title: r.title, description: r.description(settings.values) }));
  const checker = CHECKER_RULES.map((r) => ({ id: r.id, title: r.id.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase()), description: r.description }));
  const discards = figures ? discardsByRule(figures) : null;
  return (
    <section aria-labelledby="website-chat-title" className="space-y-4">
      <SectionHead
        id="website-chat-title"
        eyebrow="Website chat"
        title="The chat's AI, step by step"
        note={`Read from company/chat in the code, the same files the chat runs on. Figures for ${fmtMonth(month)}, Singapore time.`}
      />
      {!harness.ok ? (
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
      ) : null}
      <ol className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3">
        <Step step="1 · Gate" title="Fixed rules, no AI" className={WIDE}>
          {settings.read ? null : <p className="text-xs text-amber-700 dark:text-amber-400">The settings could not be read, so these are the defaults.</p>}
          {settings.values.enabled && settings.values.sharePercent === 0 ? (
            <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-sm font-medium text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">AI replies are on, but the share is 0%: only Test emails get the AI.</p>
          ) : null}
          {harness.ok && harness.unapproved.length > 0 ? (
            <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-sm font-medium text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">A Fixed reply is not approved yet, so only Test emails get the AI.</p>
          ) : null}
          <Rules rules={gate} />
        </Step>
        {harness.ok ? (
          <Step step="2 · Router" title="Works out what is asked" href={path("router")}>
            <p className="text-sm leading-5">
              Reads the last {ROUTER_MAX_MESSAGES} messages of the chat, never a customer record. Sends each question to an Expert, two at most, raises a Flag, or asks the customer to say more.
            </p>
            <List title="Chooses between" items={harness.experts.map((e) => e.name)} />
            {figures ? <p className="text-sm">Flags raised this month: {n(routerFlagsRaised(figures))}</p> : null}
            <AskedAbout months={topicMonths} month={month} />
            <p className="text-xs text-muted-foreground">Model: {harness.router.model}</p>
          </Step>
        ) : null}
        {harness.ok ? (
          <Step step="3 · Every Expert" title="Rules every Expert follows" href={path("shared")} link="Read the rules">
            <p className="text-sm leading-5">
              Each Expert&apos;s request starts with company/chat/shared.md: what every Expert must and must not do, the reply format and links. Its own file follows.
            </p>
          </Step>
        ) : null}
        {harness.ok
          ? harness.experts.map((e) => <ExpertCard key={e.id} expert={e} figures={figures} step="3 · Expert" href={path(e.id)} />)
          : null}
        {harness.ok ? (
          <Step step="4 · Composer" title="Merges a two-part answer" href={path("composer")}>
            <p className="text-sm leading-5">
              When a message asks two things, two Experts answer at once and the Checker checks each answer. The Composer sees only those two checked answers and the customer&apos;s message, and writes one reply in the order asked.
            </p>
            <p className="text-sm leading-5 text-muted-foreground">
              It may use only the two answers&apos; words and a few joining words, and drop no negation: any other word and the Checker sends the two answers as they are. If one part cannot be answered, the other is sent and the team answers the rest.
            </p>
            <ComposerFigures figures={figures} />
            <p className="text-xs text-muted-foreground">Model: {harness.composer.model}</p>
          </Step>
        ) : null}
        <Step step="5 · Checker" title="Fixed rules, no AI" className={WIDE}>
          <p className="text-sm leading-5 text-muted-foreground">An answer that breaks a rule is discarded and the chat goes to the team.</p>
          <Rules rules={checker} />
          {discards ? <p className="text-xs text-muted-foreground">Discarded this month: {plural(totalOf(discards), "answer", "answers")}</p> : null}
        </Step>
        {harness.ok ? <FlagsCard harness={harness} figures={figures} href={path("flags")} /> : null}
      </ol>
    </section>
  );
}
