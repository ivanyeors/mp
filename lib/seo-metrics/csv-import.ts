import type { SeoMetricRow } from "@/lib/seo-metrics/ingest-gsc";
import { parseCsv } from "@/lib/csv";
import { isExcludedHost, type BacklinkRecord } from "@/lib/seo-metrics/referring-domains";

export { parseCsv };

export type ReportKind =
  | "gsc_genai_chart"
  | "gsc_genai_pages"
  | "gsc_genai_countries"
  | "gsc_genai_devices"
  | "gsc_genai_filters"
  | "bing_ai_daily"
  | "gsc_links_pages"
  | "gsc_links_sites";

export const REPORT_LABELS: Record<ReportKind, string> = {
  gsc_genai_chart: "Google AI · daily impressions",
  gsc_genai_pages: "Google AI · top pages",
  gsc_genai_countries: "Google AI · countries",
  gsc_genai_devices: "Google AI · devices",
  gsc_genai_filters: "Google AI · filters",
  bing_ai_daily: "Bing AI · daily citations",
  gsc_links_pages: "Search Console · linking pages",
  gsc_links_sites: "Search Console · top linking sites",
};

const norm = (h: string) => h.trim().toLowerCase();

export function detectReport(header: string[]): ReportKind | null {
  const h = header.map(norm).join("|");
  if (h === "date|impressions") return "gsc_genai_chart";
  if (h === "top pages|impressions") return "gsc_genai_pages";
  if (h === "country|impressions") return "gsc_genai_countries";
  if (h === "device|impressions") return "gsc_genai_devices";
  if (h === "filter|value") return "gsc_genai_filters";
  if (h === "date|citations|cited pages") return "bing_ai_daily";
  if (h === "linking page|last crawled" || h === "linking page") return "gsc_links_pages";
  if (h === "site|linking pages|target pages") return "gsc_links_sites";
  return null;
}

export function parseReportDate(raw: string): string | null {
  const t = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!m) return null;
  const [, mo, d, y] = m;
  const iso = `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const dt = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== iso ? null : iso;
}

function count(raw: string): number | null {
  const n = Number(raw.replace(/,/g, "").trim());
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

export type ParsedReport =
  | { ok: true; kind: ReportKind; rows: SeoMetricRow[]; backlinks?: BacklinkRecord[]; period?: string; skipped: number }
  | { ok: false; error: string };

const TOP_LINKED_PAGES = "target page|incoming links|linking sites";

function webUrl(raw: string): URL | null {
  try {
    const url = new URL(raw.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

function parseLinksExport(
  kind: "gsc_links_pages" | "gsc_links_sites",
  body: string[][],
  importDate: string,
): Extract<ParsedReport, { ok: true }> {
  const backlinks = new Map<string, BacklinkRecord>();
  let skipped = 0;
  for (const r of body) {
    const url = webUrl(kind === "gsc_links_pages" ? (r[0] ?? "") : `https://${(r[0] ?? "").trim()}/`);
    const host = url?.hostname.toLowerCase();
    if (!url || !host || isExcludedHost(host)) {
      skipped++;
      continue;
    }
    const crawled = kind === "gsc_links_pages" ? parseReportDate(r[1] ?? "") : null;
    const source_url = kind === "gsc_links_pages" ? url.href : `https://${host}/`;
    const row: BacklinkRecord = {
      via: "gsc_csv",
      source_url,
      target_url: "",
      source_host: host,
      anchor: "",
      first_seen: crawled && crawled < importDate ? crawled : importDate,
      last_seen: importDate,
    };
    const prev = backlinks.get(source_url);
    backlinks.set(source_url, prev && prev.first_seen <= row.first_seen ? prev : row);
  }
  return { ok: true, kind, rows: [], backlinks: [...backlinks.values()], skipped };
}

const PERIOD_DIMENSION = {
  gsc_genai_pages: "page_period",
  gsc_genai_countries: "country_period",
  gsc_genai_devices: "device_period",
} as const;

export function parseReport(text: string, opts: { importDate: string; period?: string }): ParsedReport {
  const table = parseCsv(text);
  if (!table.length) return { ok: false, error: "The file is empty." };
  const kind = detectReport(table[0]);
  if (!kind && table[0].map(norm).join("|") === TOP_LINKED_PAGES) {
    return {
      ok: false,
      error:
        'This is Search Console\'s "Top linked pages" export: it lists our pages, not the sites linking to them. Export "Latest links", "More sample links" or "Top linking sites" instead.',
    };
  }
  if (!kind) {
    return {
      ok: false,
      error: `Unrecognised columns: ${table[0].join(", ")}. Expected a Search Console "Generative AI" export, a Bing "AI Performance" export, or a Search Console "Links" export: "Latest links" or "More sample links" (Linking page, Last crawled), or "Top linking sites" (Site, Linking pages, Target pages).`,
    };
  }
  const body = table.slice(1);
  if (kind === "gsc_links_pages" || kind === "gsc_links_sites") return parseLinksExport(kind, body, opts.importDate);
  let skipped = 0;

  if (kind === "gsc_genai_filters") {
    const date = body.find((r) => norm(r[0] ?? "") === "date");
    return { ok: true, kind, rows: [], period: date?.[1]?.trim() || undefined, skipped: 0 };
  }

  const rows: SeoMetricRow[] = [];
  for (const r of body) {
    if (kind === "gsc_genai_chart" || kind === "bing_ai_daily") {
      const date = parseReportDate(r[0] ?? "");
      const value = count(r[1] ?? "");
      if (!date || value === null) {
        skipped++;
        continue;
      }
      const citedPages = kind === "bing_ai_daily" ? count(r[2] ?? "") : null;
      rows.push({
        date,
        source: kind === "bing_ai_daily" ? "bing_ai" : "gsc_genai",
        dimension: "total",
        key: "",
        clicks: 0,
        impressions: value,
        position_sum: 0,
        ...(citedPages !== null ? { extra: { cited_pages: citedPages } } : {}),
      });
    } else {
      const key = (r[0] ?? "").trim();
      const value = count(r[1] ?? "");
      if (!key || value === null) {
        skipped++;
        continue;
      }
      rows.push({
        date: opts.importDate,
        source: "gsc_genai",
        dimension: PERIOD_DIMENSION[kind] as SeoMetricRow["dimension"],
        key,
        clicks: 0,
        impressions: value,
        position_sum: 0,
        extra: { period: opts.period ?? "unknown" },
      });
    }
  }
  const merged = new Map<string, SeoMetricRow>();
  for (const r of rows) {
    const id = `${r.date}|${r.dimension}|${r.key}`;
    const prev = merged.get(id);
    if (!prev) merged.set(id, r);
    else {
      prev.impressions += r.impressions;
      if (typeof r.extra?.cited_pages === "number" && typeof prev.extra?.cited_pages === "number") {
        prev.extra = { ...prev.extra, cited_pages: Math.max(prev.extra.cited_pages, r.extra.cited_pages) };
      }
    }
  }
  return { ok: true, kind, rows: [...merged.values()], skipped };
}

export function siteMismatchWarning(fileName: string, canonicalHost: string): string | null {
  const m = fileName.toLowerCase().match(/^((?:[a-z0-9-]+\.)+[a-z]{2,})_/);
  if (!m || m[1] === canonicalHost.toLowerCase()) return null;
  return `This export is for ${m[1]}, not ${canonicalHost}. Add ${canonicalHost} in Bing Webmaster Tools to track the live site.`;
}
