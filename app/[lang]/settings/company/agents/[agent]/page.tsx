import { notFound } from "next/navigation";
import { SettingsBreadcrumbDetail } from "@/components/settings/settings-breadcrumb-context";
import { requireAdminPage } from "@/lib/auth/admin";
import { loadDone } from "@/lib/company/done";
import { loadOutputs, readOutput } from "@/lib/company/load";
import { buildOverview } from "@/lib/company/overview";
import type { Report } from "@/lib/company/report";
import { readCompany, type Agent } from "@/lib/company/roster";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { AgentDetail } from "../agent-detail";
import { SetupNotice } from "../harness";

export const runtime = "nodejs";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function AgentPage({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string; agent: string }>;
  searchParams: Promise<{ file?: string | string[] }>;
}) {
  const { lang, agent: id } = await params;
  const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
  await requireAdminPage("company", locale);
  const query = await searchParams;

  const company = readCompany();
  const [outputs, done] = await Promise.all([loadOutputs(), loadDone()]);
  const ok = outputs.state === "ok";
  const overview = buildOverview(company, ok ? outputs.files : [], ok ? outputs.reports : new Map<string, Report>(), new Date());
  const views = new Map(overview.agents.map((v) => [v.agent.id, v]));
  const view = views.get(id);
  if (!view) notFound();

  const fileId = one(query.file);
  const shown = view.outputs.find((o) => o.file.id === fileId) ?? view.latest ?? null;
  const content = shown ? await readOutput(shown.file) : null;
  const chain: Agent[] = [];
  for (let boss = views.get(view.agent.parent ?? ""); boss; boss = views.get(boss.agent.parent ?? "")) chain.unshift(boss.agent);
  const team = overview.agents.filter((v) => v.agent.parent === view.agent.id);

  return (
    <div className="w-full max-w-[90rem] space-y-4 pb-14 text-foreground">
      <SettingsBreadcrumbDetail label={view.agent.name} />
      {outputs.state !== "ok" ? <SetupNotice outputs={outputs} /> : null}
      <AgentDetail view={view} chain={chain} team={team} shown={shown} content={content} okrs={company.okrs} values={overview.okrValues} done={done} />
    </div>
  );
}
