import { aiAssistantForHost, NOT_A_SOURCE } from "@/lib/analytics/ai-referrers";
import { addDays } from "@/lib/seo-metrics/dates";

export const LOST_AFTER_DAYS = 13;

export const BACKLINK_SOURCES = ["bing", "gsc_csv", "referral"] as const;
export type BacklinkSource = (typeof BACKLINK_SOURCES)[number];

export const BACKLINK_SOURCE_LABELS: Record<BacklinkSource, string> = {
  bing: "Bing Webmaster Tools",
  gsc_csv: "Search Console export",
  referral: "Referral visits",
};

export type BacklinkRecord = {
  via: BacklinkSource;
  source_url: string;
  target_url: string;
  source_host: string;
  anchor: string;
  first_seen: string;
  last_seen: string;
};

export type StoredBacklink = Pick<BacklinkRecord, "source_url" | "target_url" | "source_host" | "first_seen" | "last_seen"> & {
  via: string;
};

const OWN_DOMAINS = ["mpillow.com", "myshopify.com"];
const PAYMENT_AND_SIGN_IN = [
  "stripe.com",
  "paypal.com",
  "accounts.google.com",
  "appleid.apple.com",
  "login.microsoftonline.com",
  "login.live.com",
];
const WEBMAIL = ["outlook.live.com", "outlook.office.com", "outlook.office365.com", "com.google.android.gm"];
const WEBMAIL_HOST = /^(web)?mail\./;
const ANDROID_APP_PACKAGE = /^(com|org|net)\./;

export function referringDomain(host: string): string {
  return host.trim().toLowerCase().replace(/\.$/, "").replace(/^www\./, "");
}

export function isExcludedHost(host: string): boolean {
  const domain = referringDomain(host);
  if (!domain || !domain.includes(".")) return true;
  const under = (suffix: string) => domain === suffix || domain.endsWith(`.${suffix}`);
  return (
    [...OWN_DOMAINS, ...NOT_A_SOURCE, ...PAYMENT_AND_SIGN_IN, ...WEBMAIL].some(under) ||
    WEBMAIL_HOST.test(domain) ||
    ANDROID_APP_PACKAGE.test(domain) ||
    aiAssistantForHost(domain) !== null
  );
}

export const backlinkKey = (sourceUrl: string, targetUrl: string) => `${sourceUrl}\t${targetUrl}`;

export function mergeBacklinks(
  existing: Map<string, { first_seen: string; last_seen: string }>,
  incoming: BacklinkRecord[],
): BacklinkRecord[] {
  return incoming.flatMap((row) => {
    const old = existing.get(backlinkKey(row.source_url, row.target_url));
    if (!old) return [row];
    const first_seen = old.first_seen < row.first_seen ? old.first_seen : row.first_seen;
    const last_seen = old.last_seen > row.last_seen ? old.last_seen : row.last_seen;
    if (first_seen === old.first_seen && last_seen === old.last_seen) return [];
    return [{ ...row, first_seen, last_seen }];
  });
}

export type ReferringDomain = {
  domain: string;
  sources: BacklinkSource[];
  firstSeen: string;
  sampleUrl: string;
};

export type LostReferringDomain = ReferringDomain & { lostOn: string };

export type ReferringDomainsReport = {
  latestBingPull: string | null;
  live: number;
  newInRange: number;
  lostInRange: number;
  bySource: { source: BacklinkSource; live: number; newInRange: number }[];
  newDomains: ReferringDomain[];
  lostDomains: LostReferringDomain[];
};

const isSource = (via: string): via is BacklinkSource => (BACKLINK_SOURCES as readonly string[]).includes(via);

function isSiteRoot(url: string): boolean {
  try {
    return new URL(url).pathname === "/";
  } catch {
    return true;
  }
}

function sampleUrl(links: StoredBacklink[]): string {
  const rank = (l: StoredBacklink) => (l.via === "referral" ? 2 : 0) + (isSiteRoot(l.source_url) ? 1 : 0);
  return [...links].sort((a, b) => rank(a) - rank(b) || b.last_seen.localeCompare(a.last_seen))[0]!.source_url;
}

const earliest = (dates: string[]) => dates.reduce((a, b) => (a < b ? a : b));
const latest = (dates: string[]) => dates.reduce((a, b) => (a > b ? a : b));

export function buildReferringDomains(
  rows: StoredBacklink[],
  opts: { from: string; to: string; bingOkOn?: string | null },
): ReferringDomainsReport {
  const bingDates = [...rows.filter((r) => r.via === "bing").map((r) => r.last_seen), ...(opts.bingOkOn ? [opts.bingOkOn] : [])];
  const latestBingPull = bingDates.length ? latest(bingDates) : null;
  const lostOnOrBefore = latestBingPull ? addDays(latestBingPull, -LOST_AFTER_DAYS) : null;
  const linkLost = (l: StoredBacklink) => l.via === "bing" && lostOnOrBefore !== null && l.last_seen <= lostOnOrBefore;

  const byDomain = new Map<string, StoredBacklink[]>();
  for (const row of rows) {
    if (!isSource(row.via) || isExcludedHost(row.source_host)) continue;
    const domain = referringDomain(row.source_host);
    byDomain.set(domain, [...(byDomain.get(domain) ?? []), row]);
  }

  const inRange = (date: string) => date >= opts.from && date <= opts.to;
  const domains = [...byDomain].map(([domain, links]) => {
    const bing = links.filter((l) => l.via === "bing");
    const latestBing = bing.length ? latest(bing.map((l) => l.last_seen)) : null;
    const lost =
      latestBing !== null && bing.every(linkLost) && !links.some((l) => l.via !== "bing" && l.last_seen > latestBing);
    const perSource = new Map(
      BACKLINK_SOURCES.flatMap((source) => {
        const own = links.filter((l) => l.via === source);
        return own.length
          ? [[source, { live: own.some((l) => !linkLost(l)), firstSeen: earliest(own.map((l) => l.first_seen)) }] as const]
          : [];
      }),
    );
    return {
      domain,
      sources: [...perSource.keys()],
      perSource,
      firstSeen: earliest(links.map((l) => l.first_seen)),
      sampleUrl: sampleUrl(links),
      lostOn: lost ? latestBing : null,
    };
  });

  const live = domains.filter((d) => d.lostOn === null);
  const fresh = domains.filter((d) => inRange(d.firstSeen));
  const lostInRange = domains.filter((d) => d.lostOn !== null && inRange(d.lostOn));
  const summary = ({ domain, sources, firstSeen, sampleUrl }: (typeof domains)[number]): ReferringDomain => ({
    domain,
    sources,
    firstSeen,
    sampleUrl,
  });

  return {
    latestBingPull,
    live: live.length,
    newInRange: fresh.length,
    lostInRange: lostInRange.length,
    bySource: BACKLINK_SOURCES.map((source) => ({
      source,
      live: domains.filter((d) => d.perSource.get(source)?.live).length,
      newInRange: domains.filter((d) => {
        const seen = d.perSource.get(source);
        return seen !== undefined && inRange(seen.firstSeen);
      }).length,
    })),
    newDomains: fresh
      .sort((a, b) => b.firstSeen.localeCompare(a.firstSeen) || a.domain.localeCompare(b.domain))
      .map(summary),
    lostDomains: lostInRange
      .sort((a, b) => b.lostOn!.localeCompare(a.lostOn!) || a.domain.localeCompare(b.domain))
      .map((d) => ({ ...summary(d), lostOn: d.lostOn! })),
  };
}
