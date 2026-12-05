import type { SupabaseClient } from "@supabase/supabase-js";
import robots from "@/app/robots";
import { weeklyRunDue } from "@/lib/seo-metrics/source-runs";

export const AUDIT_USER_AGENT = "MpillowSiteAudit/1.0 (+https://www.mpillow.com)";
// ponytail: 200 pages a run and 45 s cover mpillow.com's sitemap in a day or two each week; a much
// bigger site needs its own cron or a worker outside Vercel.
export const AUDIT_LIMIT_PER_RUN = 200;
export const AUDIT_BUDGET_MS = 45_000;
export const AUDIT_CONCURRENCY = 4;
export const TITLE_MAX = 65;
export const META_DESCRIPTION_MAX = 160;
export const BROKEN_LINKS_LISTED = 5;

export const AUDIT_ISSUE_CODES = [
  "redirect",
  "http_status",
  "noindex",
  "canonical_missing",
  "canonical_elsewhere",
  "title_missing",
  "title_too_long",
  "meta_description_missing",
  "meta_description_too_long",
  "h1_missing",
  "hreflang_missing",
  "structured_data_invalid",
  "img_alt_missing",
  "broken_internal_links",
] as const;
export type AuditIssueCode = (typeof AUDIT_ISSUE_CODES)[number];
export type AuditIssue = { code: AuditIssueCode; detail: string; since: string };
type Found = Omit<AuditIssue, "since">;

export type AuditTarget = { url: string; languages: Record<string, string> };

export type SiteAuditRow = {
  url: string;
  in_sitemap: true;
  status_code: number;
  location: string | null;
  title: string | null;
  issues: AuditIssue[];
  audited_at: string;
  attempted_at: string;
  error: null;
};
export type FailedAudit = { url: string; in_sitemap: true; attempted_at: string; error: string };
export type StoredAudit = {
  url: string;
  in_sitemap: boolean;
  status_code: number | null;
  issues: AuditIssue[];
  attempted_at: string;
};

export type SiteAuditStore = {
  existing(): Promise<StoredAudit[]>;
  upsert(rows: SiteAuditRow[]): Promise<void>;
  recordFailures(rows: FailedAudit[]): Promise<void>;
  setInSitemap(urls: string[], inSitemap: boolean): Promise<void>;
};

export type ParsedPage = {
  title: string | null;
  metaDescription: string | null;
  robots: string | null;
  canonical: string | null;
  hreflang: Record<string, string>;
  h1Count: number;
  jsonLdInvalid: number;
  imagesWithoutAlt: number;
  links: string[];
};

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === "#") {
      const code = name[1]?.toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

function attributes(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const m of source.matchAll(/([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) {
    attrs[m[1]!.toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
  }
  return attrs;
}

function tagsNamed(html: string, name: string): Record<string, string>[] {
  return [...html.matchAll(new RegExp(String.raw`<${name}\b([^>]*)>`, "gi"))].map((m) => attributes(m[1] ?? ""));
}

export function parsePage(html: string): ParsedPage {
  const withoutComments = html.replace(/<!--[\s\S]*?-->/g, "");
  const jsonLd = [
    ...withoutComments.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi),
  ].map((m) => m[1] ?? "");
  const doc = withoutComments
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[\s\S]*?<\/style>/gi, "")
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, "");

  const title = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(doc)?.[1];
  const metas = tagsNamed(doc, "meta");
  const links = tagsNamed(doc, "link");
  const rels = (attrs: Record<string, string>) => (attrs.rel ?? "").toLowerCase().split(/\s+/);
  const hreflang: Record<string, string> = {};
  for (const l of links) {
    if (rels(l).includes("alternate") && l.hreflang && l.href) hreflang[l.hreflang.toLowerCase()] = l.href;
  }
  const metaNamed = (name: string) =>
    metas.find((m) => (m.name ?? "").toLowerCase() === name)?.content?.trim() ?? null;

  return {
    title: title === undefined ? null : decodeEntities(title).replace(/\s+/g, " ").trim(),
    metaDescription: metaNamed("description"),
    robots: metaNamed("robots"),
    canonical: links.find((l) => rels(l).includes("canonical"))?.href ?? null,
    hreflang,
    h1Count: [...doc.matchAll(/<h1\b/gi)].length,
    jsonLdInvalid: jsonLd.filter((block) => {
      try {
        JSON.parse(block);
        return false;
      } catch {
        return true;
      }
    }).length,
    imagesWithoutAlt: tagsNamed(doc, "img").filter((img) => !("alt" in img)).length,
    links: tagsNamed(doc, "a").flatMap((a) => (a.href ? [a.href] : [])),
  };
}

export function robotsDisallowed(): (pathAndQuery: string) => boolean {
  const rules = [robots().rules].flat().filter((r) => [r.userAgent].flat().includes("*"));
  const patterns = rules.flatMap((r) => [r.disallow ?? []].flat()).filter(Boolean);
  const res = patterns.map(
    (p) => new RegExp(`^${p.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}`),
  );
  return (pathAndQuery) => res.some((re) => re.test(pathAndQuery));
}

export function internalLinks(page: ParsedPage, pageUrl: string, disallowed: (pathAndQuery: string) => boolean): string[] {
  const host = new URL(pageUrl).host;
  const out = new Set<string>();
  for (const href of page.links) {
    let url: URL;
    try {
      url = new URL(href, pageUrl);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(url.protocol) || url.host !== host || disallowed(`${url.pathname}${url.search}`)) continue;
    url.hash = "";
    out.add(url.href);
  }
  return [...out];
}

const sameUrl = (a: string, b: string) => {
  try {
    return new URL(a).href === new URL(b).href;
  } catch {
    return false;
  }
};

export function pageIssues(
  target: AuditTarget,
  response: { status: number; location: string | null; robotsHeader: string | null },
  page: ParsedPage | null,
  brokenLinks: { url: string; status: number }[],
): Found[] {
  if (response.status >= 300 && response.status < 400) return [{ code: "redirect", detail: `${response.status} → ${response.location ?? "?"}` }];
  if (response.status >= 400 || !page) return [{ code: "http_status", detail: String(response.status) }];

  const found: Found[] = [];
  const robots = `${page.robots ?? ""},${response.robotsHeader ?? ""}`.toLowerCase();
  if (/\bnoindex\b|\bnone\b/.test(robots)) found.push({ code: "noindex", detail: robots.replace(/^,|,$/g, "") });
  if (!page.canonical) found.push({ code: "canonical_missing", detail: "" });
  else if (!sameUrl(new URL(page.canonical, target.url).href, target.url)) {
    found.push({ code: "canonical_elsewhere", detail: new URL(page.canonical, target.url).href });
  }
  if (!page.title) found.push({ code: "title_missing", detail: "" });
  else if (page.title.length > TITLE_MAX) found.push({ code: "title_too_long", detail: `${page.title.length} characters` });
  if (!page.metaDescription) found.push({ code: "meta_description_missing", detail: "" });
  else if (page.metaDescription.length > META_DESCRIPTION_MAX) {
    found.push({ code: "meta_description_too_long", detail: `${page.metaDescription.length} characters` });
  }
  if (page.h1Count === 0) found.push({ code: "h1_missing", detail: "" });
  const missing = Object.keys(target.languages).filter((lang) => !(lang.toLowerCase() in page.hreflang));
  if (missing.length) found.push({ code: "hreflang_missing", detail: missing.sort().join(", ") });
  if (page.jsonLdInvalid) found.push({ code: "structured_data_invalid", detail: `${page.jsonLdInvalid} JSON-LD block(s) do not parse` });
  if (page.imagesWithoutAlt) found.push({ code: "img_alt_missing", detail: `${page.imagesWithoutAlt} image(s)` });
  if (brokenLinks.length) {
    const listed = brokenLinks.slice(0, BROKEN_LINKS_LISTED).map((l) => `${l.url} (${l.status})`).join(", ");
    const more = brokenLinks.length - BROKEN_LINKS_LISTED;
    found.push({ code: "broken_internal_links", detail: more > 0 ? `${listed} and ${more} more` : listed });
  }
  return found;
}

export function withSince(found: Found[], previous: AuditIssue[] | undefined, now: string): AuditIssue[] {
  const since = new Map((previous ?? []).map((i) => [i.code, i.since]));
  return found.map((f) => ({ ...f, since: since.get(f.code) ?? now }));
}

export function planAudits(targets: AuditTarget[], existing: StoredAudit[], now: string, limit: number): AuditTarget[] {
  const stored = new Map(existing.map((row) => [row.url, row]));
  const byUrl = new Map(targets.map((t) => [t.url, t]));
  return [...byUrl.values()]
    .filter((t) => weeklyRunDue(stored.get(t.url)?.attempted_at ?? null, now))
    .sort((a, b) => (stored.get(a.url)?.attempted_at ?? "").localeCompare(stored.get(b.url)?.attempted_at ?? ""))
    .slice(0, limit);
}

export type SiteAuditSummary = { ok: boolean; audited: number; issues: number; failed: number; remaining: number; error?: string };

export async function runSiteAudit(
  store: SiteAuditStore,
  opts: {
    targets: AuditTarget[];
    now: string;
    fetchImpl?: typeof fetch;
    limit?: number;
    deadline?: number;
    concurrency?: number;
    disallowed?: (pathAndQuery: string) => boolean;
  },
): Promise<SiteAuditSummary> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const deadline = opts.deadline ?? Date.now() + AUDIT_BUDGET_MS;
  const disallowed = opts.disallowed ?? robotsDisallowed();
  const existing = await store.existing();
  if (opts.targets.length > 0) {
    const listed = new Set(opts.targets.map((t) => t.url));
    const left = existing.filter((row) => row.in_sitemap && !listed.has(row.url)).map((row) => row.url);
    const back = existing.filter((row) => !row.in_sitemap && listed.has(row.url)).map((row) => row.url);
    if (left.length > 0) await store.setInSitemap(left, false);
    if (back.length > 0) await store.setInSitemap(back, true);
  }
  const previous = new Map(existing.map((row) => [row.url, row]));
  const queue = planAudits(opts.targets, existing, opts.now, opts.limit ?? AUDIT_LIMIT_PER_RUN);
  const get = (url: string, method: "GET" | "HEAD") =>
    fetchImpl(url, { method, redirect: "manual", headers: { "User-Agent": AUDIT_USER_AGENT } });

  const statuses = new Map<string, Promise<number | null>>();
  for (const row of existing) if (row.status_code) statuses.set(row.url, Promise.resolve(row.status_code));
  const statusOf = (url: string) => {
    let known = statuses.get(url);
    if (!known) {
      known =
        Date.now() < deadline
          ? get(url, "HEAD").then(
              async (res) => (res.status === 405 ? (await get(url, "GET")).status : res.status),
              () => null,
            )
          : Promise.resolve(null);
      statuses.set(url, known);
    }
    return known;
  };

  const rows: SiteAuditRow[] = [];
  const failures: FailedAudit[] = [];

  async function worker() {
    while (queue.length > 0 && Date.now() < deadline) {
      const target = queue.shift()!;
      try {
        const res = await get(target.url, "GET");
        statuses.set(target.url, Promise.resolve(res.status));
        const html = res.status >= 200 && res.status < 300 ? await res.text() : null;
        const page = html === null ? null : parsePage(html);
        const links = page ? internalLinks(page, target.url, disallowed) : [];
        const checked = await Promise.all(links.map(async (url) => ({ url, status: await statusOf(url) })));
        const broken = checked.flatMap((l) => (l.status !== null && l.status >= 400 ? [{ url: l.url, status: l.status }] : []));
        const found = pageIssues(
          target,
          { status: res.status, location: res.headers.get("location"), robotsHeader: res.headers.get("x-robots-tag") },
          page,
          broken,
        );
        rows.push({
          url: target.url,
          in_sitemap: true,
          status_code: res.status,
          location: res.headers.get("location"),
          title: page?.title ?? null,
          issues: withSince(found, previous.get(target.url)?.issues, opts.now),
          audited_at: opts.now,
          attempted_at: opts.now,
          error: null,
        });
      } catch (e) {
        failures.push({
          url: target.url,
          in_sitemap: true,
          attempted_at: opts.now,
          error: e instanceof Error ? e.message : "fetch failed",
        });
      }
    }
  }

  await Promise.all(Array.from({ length: opts.concurrency ?? AUDIT_CONCURRENCY }, worker));
  await store.upsert(rows);
  await store.recordFailures(failures);
  return {
    ok: failures.length === 0,
    audited: rows.length,
    issues: rows.reduce((n, r) => n + r.issues.length, 0),
    failed: failures.length,
    remaining: queue.length,
    ...(failures[0] ? { error: failures[0].error } : {}),
  };
}

const PAGE = 1000;
const URLS_PER_UPDATE = 100;

export function createSupabaseSiteAuditStore(admin: SupabaseClient): SiteAuditStore {
  return {
    async existing() {
      const out: StoredAudit[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await admin
          .from("seo_site_audits")
          .select("url, in_sitemap, status_code, issues, attempted_at")
          .order("url", { ascending: true })
          .range(from, from + PAGE - 1);
        if (error) throw new Error(`seo_site_audits read: ${error.message}`);
        out.push(...((data ?? []) as StoredAudit[]));
        if (!data || data.length < PAGE) return out;
      }
    },
    async upsert(rows) {
      for (let i = 0; i < rows.length; i += PAGE) {
        const { error } = await admin.from("seo_site_audits").upsert(rows.slice(i, i + PAGE), { onConflict: "url" });
        if (error) throw new Error(`seo_site_audits upsert: ${error.message}`);
      }
    },
    async recordFailures(rows) {
      if (rows.length === 0) return;
      const { error } = await admin.from("seo_site_audits").upsert(rows, { onConflict: "url" });
      if (error) throw new Error(`seo_site_audits failures: ${error.message}`);
    },
    async setInSitemap(urls, inSitemap) {
      for (let i = 0; i < urls.length; i += URLS_PER_UPDATE) {
        const { error } = await admin
          .from("seo_site_audits")
          .update({ in_sitemap: inSitemap })
          .in("url", urls.slice(i, i + URLS_PER_UPDATE));
        if (error) throw new Error(`seo_site_audits in_sitemap: ${error.message}`);
      }
    },
  };
}

export async function runSiteAuditFromEnv(
  admin: SupabaseClient,
  entries: { url: string; alternates?: { languages?: Record<string, string | URL | undefined> } }[],
  now: string,
): Promise<SiteAuditSummary | { ok: true; skipped: string }> {
  if (process.env.VERCEL_ENV !== "production") return { ok: true, skipped: "runs on production only" };
  return runSiteAudit(createSupabaseSiteAuditStore(admin), {
    targets: entries.map((e) => ({
      url: e.url,
      languages: Object.fromEntries(
        Object.entries(e.alternates?.languages ?? {}).flatMap(([k, v]) => (v ? [[k, String(v)]] : [])),
      ),
    })),
    now,
  });
}
