export type PageSeo = {
  status: number;
  noindex: boolean;
  canonical: string | null;
  alternates: Map<string, string>;
};

export function decodeHtmlEntities(s: string): string {
  return s.replace(/&amp;/g, "&").replace(/&#x26;/gi, "&").replace(/&quot;/g, '"');
}

function attr(tag: string, name: string): string | null {
  const m = new RegExp(`\\s${name}="([^"]*)"`, "i").exec(tag);
  return m ? decodeHtmlEntities(m[1]) : null;
}

function alternateLinks(markup: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const tag of markup.match(/<(?:xhtml:)?link\b[^>]*>/gi) ?? []) {
    if (attr(tag, "rel")?.toLowerCase() !== "alternate") continue;
    const lang = attr(tag, "hreflang");
    const href = attr(tag, "href");
    if (lang && href) out.set(lang, href);
  }
  return out;
}

export function pageSeo(status: number, robotsHeader: string | null, html: string): PageSeo {
  const head = html.split(/<\/head>/i)[0];
  const robotsMeta = (head.match(/<meta\b[^>]*>/gi) ?? []).find((t) => attr(t, "name")?.toLowerCase() === "robots");
  const robots = `${robotsHeader ?? ""} ${robotsMeta ? (attr(robotsMeta, "content") ?? "") : ""}`;
  const canonicalTag = (head.match(/<link\b[^>]*>/gi) ?? []).find((t) => attr(t, "rel")?.toLowerCase() === "canonical");
  return {
    status,
    noindex: /\bnoindex\b/i.test(robots),
    canonical: canonicalTag ? attr(canonicalTag, "href") : null,
    alternates: alternateLinks(head),
  };
}

export function sitemapAlternates(xml: string): Map<string, Map<string, string>> {
  const out = new Map<string, Map<string, string>>();
  for (const block of xml.match(/<url>[\s\S]*?<\/url>/g) ?? []) {
    const loc = /<loc>([^<]+)<\/loc>/.exec(block);
    if (loc) out.set(decodeHtmlEntities(loc[1].trim()), alternateLinks(block));
  }
  return out;
}
