import { CalendarClock, ExternalLink, Target } from "lucide-react";
import { Markdown } from "@/components/ui/markdown";
import type { AgentView, Output, OkrValue } from "@/lib/company/overview";
import type { Agent, Okr } from "@/lib/company/roster";
import { cn } from "@/lib/utils";
import { AgentLink } from "./agent-link";
import { Empty, Heartbeat, LABEL, PANEL, Pill } from "./bits";
import { DoneButton } from "./done-button";
import { AgentFace } from "./faces";
import { HEALTH, RAG, fmtDay, fmtWhen, okrTone } from "./format";
import { ReportView } from "./report-view";

export function AgentDetail({
  view,
  chain,
  team,
  shown,
  content,
  okrs,
  values,
  done,
}: {
  view: AgentView;
  chain: Agent[];
  team: AgentView[];
  shown: Output | null;
  content: string | null;
  okrs: Okr[];
  values: Record<string, OkrValue>;
  done: Set<string>;
}) {
  const { agent } = view;
  const fileLabel = (o: Output) => (o.name.kind === "draft" ? `Draft · ${o.name.slug}` : o.name.kind === "file" ? (o.name.slug ?? o.file.name) : `${o.name.kind[0].toUpperCase()}${o.name.kind.slice(1)} report`);
  const files = view.outputs.filter((o) => !done.has(o.file.id));
  const hidden = view.outputs.filter((o) => done.has(o.file.id));
  const numbers = shown && shown.file.id === view.latest?.file.id ? (view.latest?.report?.numbers ?? []) : [];
  const krs = okrs.filter((o) => o.owner === agent.id && o.level === "KR");
  const filed = view.beats.filter((b) => b.state === "filed").length;
  return (
    <div className="space-y-6">
      <header className="relative overflow-hidden rounded-3xl border bg-gradient-to-br from-muted/80 via-muted/30 to-background px-5 pb-5 pt-5 md:px-7 md:pt-6">
        <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-emerald-500/10 blur-3xl" />
        <nav aria-label="Reports to" className={cn(LABEL, "relative flex flex-wrap items-center gap-x-1.5 gap-y-1")}>
          <span>Reports to</span>
          {chain.length ? (
            chain.map((boss, i) => (
              <span key={boss.id} className="inline-flex items-center gap-1.5">
                {i > 0 ? <span aria-hidden="true">→</span> : null}
                <AgentLink agent={boss.id} className="rounded text-foreground/80 underline decoration-foreground/25 underline-offset-4 transition hover:text-foreground hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {boss.name}
                </AgentLink>
              </span>
            ))
          ) : (
            <span className="text-foreground/80">Founder</span>
          )}
        </nav>
        <div className="relative mt-3 flex items-start gap-3">
          <AgentFace id={agent.id} health={view.health} size="lg" />
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold leading-tight tracking-tight md:text-3xl">{agent.name}</h1>
            {agent.mission ? <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{agent.mission}</p> : null}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-1.5">
          <Pill className={cn("bg-background ring-1 ring-border", HEALTH[view.health].text)}>{HEALTH[view.health].label}</Pill>
          {agent.cadence ? (
            <Pill className="bg-background text-foreground ring-1 ring-border">
              <CalendarClock className="h-3 w-3" aria-hidden="true" />
              {agent.cadence}
            </Pill>
          ) : null}
          {view.nextRun ? <Pill className="bg-background text-foreground ring-1 ring-border">Next {fmtWhen(view.nextRun)}</Pill> : null}
          {agent.framework ? (
            <Pill className="bg-background text-foreground ring-1 ring-border">
              <Target className="h-3 w-3" aria-hidden="true" />
              {agent.framework}
            </Pill>
          ) : null}
          {agent.link ? (
            <a href={agent.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[11px] font-medium text-primary-foreground transition hover:opacity-90">
              Its dashboard <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          ) : null}
        </div>
        {view.beats.length ? (
          <div className="mt-4 flex items-end gap-3">
            <Heartbeat beats={view.beats} big />
            <p className="text-[11px] leading-4 text-muted-foreground">
              Last {view.beats.length} scheduled runs
              <span className="block">{filed} filed a report</span>
            </p>
          </div>
        ) : null}
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_20rem] xl:gap-8">
        <div className="min-w-0 space-y-6">
          {numbers.length ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {numbers.map((n) => (
                <div key={n.kpi} className="rounded-xl border bg-card p-3">
                  <p className="flex items-start gap-1.5 text-[11px] leading-4 text-muted-foreground">
                    <span className={cn("mt-1 h-1.5 w-1.5 shrink-0 rounded-full", n.rag ? RAG[n.rag] : "bg-muted-foreground/40")} aria-hidden="true" />
                    {n.kpi}
                  </p>
                  <p className="mt-1 text-lg font-semibold leading-6 tabular-nums">{n.now || "—"}</p>
                  {n.target || n.before ? (
                    <p className="text-[11px] text-muted-foreground">
                      {n.before ? `was ${n.before}` : ""}
                      {n.before && n.target ? " · " : ""}
                      {n.target ? `target ${n.target}` : ""}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}

          {shown ? (
            <ReportView agent={agent} output={shown} content={content} done={done} />
          ) : (
            <Empty>
              {agent.kind === "dept"
                ? "A department files nothing itself. Open one of its agents."
                : view.nextRun
                  ? `No report in Drive yet. Next run ${fmtWhen(view.nextRun)}.`
                  : "No report in Drive yet."}
            </Empty>
          )}
        </div>

        <aside aria-label="About this agent" className="min-w-0 space-y-4">
          {krs.length ? (
            <section className={cn(PANEL, "p-4")}>
              <h2 className={cn(LABEL, "mb-2")}>Key results</h2>
              <ul className="space-y-2.5">
                {krs.map((kr) => (
                  <li key={kr.id} className="text-xs">
                    <p className="leading-4"><span className="font-mono text-muted-foreground">{kr.id}</span> {kr.text}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <Pill className={okrTone(values[kr.id]?.status)}>{values[kr.id]?.status || "Not measured"}</Pill>
                      <span className="text-muted-foreground">{values[kr.id]?.current || kr.baseline || "—"} → {kr.target || "—"}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {team.length ? (
            <section className={cn(PANEL, "p-4")}>
              <h2 className={cn(LABEL, "mb-2")}>{agent.kind === "dept" ? "Its agents" : "Its team"}</h2>
              <ul className="space-y-0.5">
                {team.map((t) => (
                  <li key={t.agent.id}>
                    <AgentLink agent={t.agent.id} className="flex items-center gap-2.5 rounded-xl p-1.5 transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <AgentFace id={t.agent.id} health={t.health} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium leading-5">{t.agent.name}</span>
                        <span className={cn("block truncate text-[11px] leading-4", HEALTH[t.health].text)}>{HEALTH[t.health].label}</span>
                      </span>
                    </AgentLink>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {agent.kind !== "dept" ? (
            <section className={cn(PANEL, "p-4")}>
              <h2 className={cn(LABEL, "mb-2")}>Files in Drive</h2>
              {files.length ? (
                <ul className="space-y-0.5">
                  {files.slice(0, 24).map((o) => (
                    <li key={o.file.id} className="flex items-center gap-1">
                      <AgentLink
                        agent={agent.id}
                        file={o.file.id}
                        aria-current={shown?.file.id === o.file.id ? "true" : undefined}
                        className={cn("flex min-w-0 flex-1 items-baseline gap-2 rounded-md px-1.5 py-1 text-xs transition hover:bg-muted", shown?.file.id === o.file.id && "bg-muted font-medium")}
                      >
                        <span className="shrink-0 font-mono tabular-nums text-muted-foreground">{fmtDay(o.name.date)}</span>
                        <span className="truncate">{fileLabel(o)}</span>
                      </AgentLink>
                      <DoneButton itemRef={o.file.id} agent={agent.id} done={false} what={`${fileLabel(o)}, ${fmtDay(o.name.date)}`} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">{hidden.length ? "Every file is marked done." : "Nothing filed yet."}</p>
              )}
              {hidden.length ? (
                <details className="group mt-2 text-xs">
                  <summary className="cursor-pointer list-none px-1.5 font-medium text-muted-foreground marker:hidden">
                    <span className="mr-1 inline-block transition group-open:rotate-90">›</span>Done · {hidden.length}
                  </summary>
                  <ul className="mt-1 space-y-0.5">
                    {hidden.map((o) => (
                      <li key={o.file.id} className="flex items-center gap-1 text-muted-foreground">
                        <AgentLink agent={agent.id} file={o.file.id} className="flex min-w-0 flex-1 items-baseline gap-2 rounded-md px-1.5 py-1 transition hover:bg-muted">
                          <span className="shrink-0 font-mono tabular-nums">{fmtDay(o.name.date)}</span>
                          <span className="truncate line-through">{fileLabel(o)}</span>
                        </AgentLink>
                        <DoneButton itemRef={o.file.id} agent={agent.id} done what={`${fileLabel(o)}, ${fmtDay(o.name.date)}`} />
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </section>
          ) : null}
        </aside>
      </div>

      {agent.kind !== "dept" ? (
        <details className="group rounded-2xl border bg-muted/20">
          <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium marker:hidden">
            <span className="mr-1 inline-block transition group-open:rotate-90">›</span> How this agent works
            <span className="ml-2 font-mono text-[11px] font-normal text-muted-foreground">company/{agent.file.path}</span>
          </summary>
          <div className="border-t px-4 py-3">
            <Markdown>{agent.body}</Markdown>
          </div>
        </details>
      ) : null}
    </div>
  );
}
