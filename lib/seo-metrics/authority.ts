import { DR_VERSION, MAX_COMPETITORS, OWN_DOMAIN } from "@/lib/seo-metrics/ahrefs-dr";
import { addDays } from "@/lib/seo-metrics/dates";

export { MAX_COMPETITORS };
export const DR_CHANGE_DAYS = 28;
export const MAX_COMPETITOR_LABEL = 60;

export type AuthoritySnapshot = {
  date: string;
  provider: string;
  target: string;
  metric: string;
  version: string;
  value: number;
};

export type DrPoint = { date: string; value: number };
export type DrFigure = { current: number | null; date: string | null; change: number | null };
export type CompetitorRow = { domain: string; label: string | null };
export type CompetitorDr = CompetitorRow & DrFigure & { overLimit: boolean };

export function drSeries(rows: AuthoritySnapshot[], target: string): DrPoint[] {
  return rows
    .filter(
      (r) =>
        r.provider === "ahrefs" &&
        r.metric === "domain_rating" &&
        r.version === DR_VERSION &&
        r.target === target &&
        Number.isFinite(r.value),
    )
    .map((r) => ({ date: r.date, value: r.value }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function drFigure(series: DrPoint[]): DrFigure {
  const current = series.at(-1);
  if (!current) return { current: null, date: null, change: null };
  const baselineDate = addDays(current.date, -DR_CHANGE_DAYS);
  const baseline = series.filter((p) => p.date <= baselineDate).at(-1);
  return {
    current: current.value,
    date: current.date,
    change: baseline ? Math.round((current.value - baseline.value) * 10) / 10 : null,
  };
}

export function buildAuthority(
  rows: AuthoritySnapshot[],
  opts: { from: string; to: string; competitors: CompetitorRow[] },
) {
  const own = drSeries(rows, OWN_DOMAIN);
  return {
    own: {
      domain: OWN_DOMAIN,
      ...drFigure(own),
      series: own.filter((p) => p.date >= opts.from && p.date <= opts.to),
    },
    competitors: opts.competitors
      .map((c, i): CompetitorDr => ({ ...c, ...drFigure(drSeries(rows, c.domain)), overLimit: i >= MAX_COMPETITORS }))
      .sort((a, b) => (b.current ?? -1) - (a.current ?? -1) || a.domain.localeCompare(b.domain)),
  };
}

const HOST_LABEL = "(?!-)[a-z0-9-]{1,63}(?<!-)";
const DOMAIN = new RegExp(`^${HOST_LABEL}(\\.${HOST_LABEL})*\\.[a-z]{2,}$`);

export type CompetitorInput = { domain: string; label?: string | null };
export type ParsedCompetitor = { ok: true; value: CompetitorRow } | { ok: false; error: string };

export function parseCompetitorDomain(raw: string): { ok: true; domain: string } | { ok: false; error: string } {
  const text = String(raw ?? "").trim().toLowerCase();
  if (!text) return { ok: false, error: "Enter a competitor's website, e.g. example.com." };
  if (text.length > 253) return { ok: false, error: "That address is too long." };
  let host: string;
  try {
    host = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(text) ? text : `https://${text}`).hostname;
  } catch {
    return { ok: false, error: "That is not a website address, e.g. example.com." };
  }
  const domain = host.replace(/\.$/, "").replace(/^www\./, "");
  if (!DOMAIN.test(domain)) return { ok: false, error: "That is not a website address, e.g. example.com." };
  if (domain === OWN_DOMAIN || domain.endsWith(`.${OWN_DOMAIN}`)) {
    return { ok: false, error: "That is our own site. Its Domain Rating is tracked already." };
  }
  return { ok: true, domain };
}

export function validateCompetitor(input: CompetitorInput, activeDomains: string[]): ParsedCompetitor {
  const parsed = parseCompetitorDomain(input?.domain);
  if (!parsed.ok) return parsed;
  const label = String(input?.label ?? "").replace(/\s+/g, " ").trim();
  if (label.length > MAX_COMPETITOR_LABEL) {
    return { ok: false, error: `Keep the name to ${MAX_COMPETITOR_LABEL} characters.` };
  }
  if (activeDomains.filter((d) => d !== parsed.domain).length >= MAX_COMPETITORS) {
    return {
      ok: false,
      error: `Track at most ${MAX_COMPETITORS} competitors: Ahrefs' free Domain Rating licence forbids bulk use. Remove one first.`,
    };
  }
  return { ok: true, value: { domain: parsed.domain, label: label || null } };
}
