import { requireAdminPage } from "@/lib/auth/admin";
import { loadDone } from "@/lib/company/done";
import { draftRef } from "@/lib/company/items";
import { loadOutputs, loadSpend, readOutput } from "@/lib/company/load";
import { fleetRatios, networkLayout, outcomeCounts, reportsByTeam, runLanes, teamsOf } from "@/lib/company/insights";
import { buildOverview, okrTree, type Output } from "@/lib/company/overview";
import type { Report } from "@/lib/company/report";
import { agentTree, readCompany } from "@/lib/company/roster";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { Activity } from "./activity";
import { AgentDetail } from "./agent-detail";
import { HarnessCopy, SetupNotice } from "./harness";
import { Hero } from "./hero";
import { NeedsYou } from "./inbox";
import { AgentSheet } from "./interactive";
import { Okrs } from "./okrs";
import { OrgChart, type Flags } from "./org-chart";
import { Pulse } from "./pulse";
import { Spend } from "./spend";

export const runtime = "nodejs";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function AgentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string }>;
  searchParams: Promise<{ agent?: string | string[]; file?: string | string[]; spend?: string | string[] }>;
}) {
  const { lang } = await params;
  const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
  await requireAdminPage("company", locale);
  const query = await searchParams;

  const company = readCompany();
  const root = agentTree(company.agents);
  if (!root) throw new Error("company/agents has no Agent 0");

  const [outputs, done] = await Promise.all([loadOutputs(), loadDone()]);
  const ok = outputs.state === "ok";
  const drive = ok && outputs.source === "drive";
  const now = new Date();
  const overview = buildOverview(company, ok ? outputs.files : [], ok ? outputs.reports : new Map<string, Report>(), now);
  const views = new Map(overview.agents.map((v) => [v.agent.id, v]));
  const names = new Map(company.agents.map((a) => [a.id, a.name]));

  const asking = new Set([...overview.decisions.map((d) => d.agent), ...overview.alerts.filter((a) => a.severity === "critical" || a.severity === "high").map((a) => a.agent)]);
  const flags: Flags = {
    attention: new Set(overview.agents.filter((v) => ["failed", "missed", "degraded"].includes(v.health) || asking.has(v.agent.id)).map((v) => v.agent.id)),
    quiet: new Set(overview.agents.filter((v) => v.agent.kind !== "dept" && (v.agent.status !== "Live" || v.health === "none")).map((v) => v.agent.id)),
  };

  const selected = views.get(one(query.agent) ?? "") ?? null;
  const fileId = one(query.file);
  const shown: Output | null = selected ? (selected.outputs.find((o) => o.file.id === fileId) ?? selected.latest ?? null) : null;
  const [content, spend] = await Promise.all([shown ? readOutput(shown.file) : null, ok ? loadSpend(outputs.files) : null]);
  const chain: string[] = [];
  for (let id = selected?.agent.parent ?? null; id; id = views.get(id)?.agent.parent ?? null) chain.unshift(names.get(id) ?? id);
  const outputCount = ok ? outputs.files.filter((f) => !f.folder.startsWith("_company")).length : 0;

  const { teams, teamOf } = teamsOf(root);
  const days = reportsByTeam(overview.agents, teamOf, now);
  const since = days[0].date;
  const reportCounts = new Map(overview.agents.map((v) => [v.agent.id, v.outputs.filter((o) => o.name.kind !== "draft" && o.name.kind !== "file" && o.name.date >= since).length]));
  const sync = drive ? { same: overview.copies.filter((c) => c.state === "same").length, total: overview.copies.length } : null;

  return (
    <div className="@container relative isolate w-full pb-14 text-foreground">
      <div aria-hidden="true" className="pointer-events-none absolute -top-40 right-0 -z-10 h-[28rem] w-[28rem] rounded-full bg-foreground/[0.04] blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 -top-10 -z-10 h-[28rem] opacity-[0.06] [background-image:linear-gradient(to_right,var(--foreground)_1px,transparent_1px),linear-gradient(to_bottom,var(--foreground)_1px,transparent_1px)] [background-size:28px_28px] [mask-image:radial-gradient(ellipse_at_top,#000_20%,transparent_70%)]" />
      <div className="space-y-10">
        <div className="space-y-3">
          <Hero overview={overview} outputs={outputs} teams={teams.length} attention={flags.attention.size} sync={sync} />
          {outputs.state !== "ok" ? <SetupNotice outputs={outputs} /> : null}
          {drive ? <HarnessCopy copies={overview.copies} outputs={outputs} /> : null}
        </div>
        <Okrs branches={okrTree(company.okrs)} values={overview.okrValues} />
        {ok ? (
          <Pulse
            net={networkLayout(root)}
            views={overview.agents}
            reports={reportCounts}
            hot={flags.attention}
            ratios={fleetRatios(overview.agents, drive ? overview.copies : null, company.okrs, overview.okrValues)}
          />
        ) : null}
        <OrgChart root={root} views={views} selected={selected?.agent.id ?? null} flags={flags} outputCount={outputCount} copies={overview.copies} driveOk={drive} />
        <NeedsYou decisions={overview.decisions} alerts={overview.alerts} drafts={overview.drafts.filter((d) => !done.has(draftRef(d.agent, d.text)))} who={{ names, health: new Map(overview.agents.map((v) => [v.agent.id, v.health])) }} />
        {ok ? <Spend spend={spend} month={one(query.spend)} names={names} /> : null}
        <Activity feed={overview.feed} names={names} charts={{ days, teams, lanes: runLanes(overview.agents, teamOf, now), outcomes: outcomeCounts(overview.agents, now), now }} />
      </div>
      {selected ? (
        <AgentSheet title={selected.agent.name} description={selected.agent.mission ?? "Agent details and its newest report"}>
          <AgentDetail view={selected} chain={chain.length ? chain : ["Founder"]} shown={shown} content={content} okrs={company.okrs} values={overview.okrValues} done={done} />
        </AgentSheet>
      ) : null}
    </div>
  );
}
