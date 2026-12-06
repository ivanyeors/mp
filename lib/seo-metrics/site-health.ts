import {
  AUDIT_ISSUE_CODES,
  META_DESCRIPTION_MAX,
  TITLE_MAX,
  type AuditIssueCode,
} from "@/lib/seo-metrics/site-audit";

export const AUDIT_ISSUE_LABELS: Record<AuditIssueCode, string> = {
  redirect: "Redirects to another address",
  http_status: "Answers with an error instead of the page",
  noindex: "Tells search engines not to index it",
  canonical_missing: "No canonical link",
  canonical_elsewhere: "Canonical link points to another page",
  title_missing: "No page title",
  title_too_long: `Title longer than ${TITLE_MAX} characters`,
  meta_description_missing: "No meta description",
  meta_description_too_long: `Meta description longer than ${META_DESCRIPTION_MAX} characters`,
  h1_missing: "No main heading (H1)",
  hreflang_missing: "Missing a link to its other-language version (hreflang)",
  structured_data_invalid: "Structured data (JSON-LD) does not parse",
  img_alt_missing: "Images without alt text",
  broken_internal_links: "Links to pages of ours that are broken",
};

export const BING_CRAWL_ISSUE_LABELS: Record<string, string> = {
  Code4xx: "Page not found or refused (4xx)",
  Code5xx: "Server error (5xx)",
  ContainsMalware: "Flagged as containing malware",
  ImportantUrlBlockedByRobotsTxt: "Important page blocked by robots.txt",
  BlockedByRobotsTxt: "Blocked by robots.txt",
  DnsErrors: "DNS errors",
  TimeOutErrors: "Timed out",
  Code301: "Permanent redirect (301)",
  Code302: "Temporary redirect (302)",
};

export type SiteAuditReportRow = {
  url: string;
  status_code: number | null;
  title: string | null;
  issues: unknown;
  audited_at: string | null;
  attempted_at: string;
  error: string | null;
};

export type BingCrawlIssueReportRow = {
  seen_on: string;
  url: string;
  http_code: number | null;
  issues: string[] | null;
  in_links: number | null;
};

export type SiteHealthPage = { url: string; detail: string; since: string | null };
export type SiteHealthGroup = { code: string; label: string; since: string | null; pages: SiteHealthPage[] };
export type DuplicateTitleGroup = { title: string; urls: string[] };
export type BingCrawlPage = { url: string; httpCode: number | null; inLinks: number | null };
export type BingCrawlGroup = { issue: string; label: string; pages: BingCrawlPage[] };

export type SiteHealthReport = {
  pagesChecked: number;
  pagesWithIssues: number;
  lastCrawled: string | null;
  groups: SiteHealthGroup[];
  duplicateTitles: DuplicateTitleGroup[];
  couldNotCheck: { url: string; error: string; attemptedAt: string }[];
  bing: { seenOn: string | null; pages: number; groups: BingCrawlGroup[] };
};

type StoredIssue = { code: string; detail: string; since: string | null };

export function openIssues(value: unknown): StoredIssue[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown) => {
    if (!item || typeof item !== "object") return [];
    const { code, detail, since } = item as Record<string, unknown>;
    if (typeof code !== "string" || !code) return [];
    return [{ code, detail: typeof detail === "string" ? detail : "", since: typeof since === "string" && since ? since : null }];
  });
}

const rankIn = (order: readonly string[], value: string) => {
  const i = order.indexOf(value);
  return i === -1 ? order.length : i;
};

const earliest = (dates: (string | null)[]) =>
  dates.filter((d): d is string => d !== null).sort()[0] ?? null;

export function duplicateTitles(rows: Pick<SiteAuditReportRow, "url" | "status_code" | "title">[]): DuplicateTitleGroup[] {
  const byTitle = new Map<string, { title: string; urls: Set<string> }>();
  for (const row of rows) {
    const title = row.title?.trim();
    if (row.status_code !== 200 || !title) continue;
    const key = title.toLowerCase();
    const group = byTitle.get(key) ?? { title, urls: new Set<string>() };
    group.urls.add(row.url);
    byTitle.set(key, group);
  }
  return [...byTitle.values()]
    .filter((g) => g.urls.size >= 2)
    .map((g) => ({ title: g.title, urls: [...g.urls].sort() }))
    .sort((a, b) => b.urls.length - a.urls.length || a.title.localeCompare(b.title));
}

export function bingCrawlReport(rows: BingCrawlIssueReportRow[], bingOkAt: string | null): SiteHealthReport["bing"] {
  const seenOn = rows.map((r) => r.seen_on).sort().at(-1) ?? null;
  const cleanPull = bingOkAt?.slice(0, 10) ?? null;
  if (cleanPull && (seenOn === null || cleanPull > seenOn)) return { seenOn: cleanPull, pages: 0, groups: [] };
  const latest = rows.filter((r) => r.seen_on === seenOn);
  const groups = new Map<string, BingCrawlPage[]>();
  for (const row of latest) {
    for (const issue of new Set(row.issues ?? [])) {
      const pages = groups.get(issue) ?? [];
      pages.push({ url: row.url, httpCode: row.http_code, inLinks: row.in_links });
      groups.set(issue, pages);
    }
  }
  const order = Object.keys(BING_CRAWL_ISSUE_LABELS);
  return {
    seenOn,
    pages: new Set(latest.filter((r) => (r.issues ?? []).length > 0).map((r) => r.url)).size,
    groups: [...groups.entries()]
      .map(([issue, pages]) => ({
        issue,
        label: BING_CRAWL_ISSUE_LABELS[issue] ?? issue,
        pages: pages.sort((a, b) => a.url.localeCompare(b.url)),
      }))
      .sort((a, b) => rankIn(order, a.issue) - rankIn(order, b.issue) || a.issue.localeCompare(b.issue)),
  };
}

export function buildSiteHealth(
  audits: SiteAuditReportRow[],
  bingRows: BingCrawlIssueReportRow[],
  bingOkAt: string | null,
): SiteHealthReport {
  const groups = new Map<string, SiteHealthPage[]>();
  let pagesWithIssues = 0;
  for (const row of audits) {
    const issues = openIssues(row.issues);
    if (issues.length) pagesWithIssues++;
    for (const issue of issues) {
      const pages = groups.get(issue.code) ?? [];
      pages.push({ url: row.url, detail: issue.detail, since: issue.since });
      groups.set(issue.code, pages);
    }
  }

  return {
    pagesChecked: audits.filter((r) => r.audited_at !== null).length,
    pagesWithIssues,
    lastCrawled: audits.map((r) => r.audited_at).filter((d): d is string => d !== null).sort().at(-1) ?? null,
    groups: [...groups.entries()]
      .map(([code, pages]) => ({
        code,
        label: AUDIT_ISSUE_LABELS[code as AuditIssueCode] ?? code,
        since: earliest(pages.map((p) => p.since)),
        pages: pages.sort((a, b) => a.url.localeCompare(b.url)),
      }))
      .sort((a, b) => rankIn(AUDIT_ISSUE_CODES, a.code) - rankIn(AUDIT_ISSUE_CODES, b.code) || a.code.localeCompare(b.code)),
    duplicateTitles: duplicateTitles(audits),
    couldNotCheck: audits
      .filter((r): r is SiteAuditReportRow & { error: string } => r.error !== null)
      .map((r) => ({ url: r.url, error: r.error, attemptedAt: r.attempted_at }))
      .sort((a, b) => a.url.localeCompare(b.url)),
    bing: bingCrawlReport(bingRows, bingOkAt),
  };
}

const cell = (text: string) => text.replace(/\s+/g, " ").trim();
const line = (...cells: string[]) => cells.map(cell).join("\t").replace(/\t+$/, "");

export function siteHealthAsText(report: SiteHealthReport): string {
  return [
    ...report.groups.flatMap((g) => g.pages.map((p) => line(g.label, p.url, p.detail))),
    ...report.duplicateTitles.flatMap((g) => g.urls.map((url) => line("Same title as other pages", url, g.title))),
    ...report.bing.groups.flatMap((g) => g.pages.map((p) => line(`Bing: ${g.label}`, p.url))),
    ...report.couldNotCheck.map((r) => line("Could not check", r.url, r.error)),
  ].join("\n");
}
