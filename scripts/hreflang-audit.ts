import { decodeHtmlEntities, pageSeo, sitemapAlternates, type PageSeo } from "@/lib/seo/hreflang-audit";

const origin = process.argv[2] ?? "https://www.mpillow.com";
const extra = process.argv.slice(3);

const cache = new Map<string, Promise<PageSeo>>();

function load(url: string): Promise<PageSeo> {
  let hit = cache.get(url);
  if (!hit) {
    hit = fetch(url, { redirect: "manual" }).then(async (res) =>
      pageSeo(res.status, res.headers.get("x-robots-tag"), res.status === 200 ? await res.text() : ""),
    );
    cache.set(url, hit);
  }
  return hit;
}

async function main() {
  const sitemapXml = await (await fetch(`${origin}/sitemap.xml`)).text();
  const fromSitemap = sitemapAlternates(sitemapXml);
  const pages = [...new Set([...fromSitemap.keys(), ...extra.map((p) => new URL(p, origin).toString())])];
  const failures: string[] = [];

  for (const url of pages) {
    const page = await load(url);
    if (page.status !== 200) failures.push(`${url}: listed page returns ${page.status}`);
    if (page.noindex && page.alternates.size) failures.push(`${url}: noindex page emits hreflang (${[...page.alternates.keys()].join(", ")})`);
    if (page.noindex && fromSitemap.has(url)) failures.push(`${url}: noindex page is in the sitemap`);
    if (page.alternates.size && page.canonical && page.canonical !== url) {
      failures.push(`${url}: emits hreflang but canonical is ${page.canonical}`);
    }
    const declared = new Map([...(fromSitemap.get(url) ?? []), ...page.alternates]);
    for (const [lang, alt] of declared) {
      if (alt === url) continue;
      const target = await load(alt);
      if (target.status !== 200) failures.push(`${url}: ${lang} alternate ${alt} returns ${target.status}`);
      else if (target.noindex) failures.push(`${url}: ${lang} alternate ${alt} is noindex`);
      else if (![...target.alternates.values()].includes(url)) failures.push(`${url}: ${lang} alternate ${alt} does not link back`);
    }
  }

  console.log(`checked ${pages.length} pages, ${cache.size} URLs fetched`);
  for (const f of failures) console.log(`FAIL ${decodeHtmlEntities(f)}`);
  console.log(failures.length ? `${failures.length} failures` : "no failures");
  process.exitCode = failures.length ? 1 : 0;
}

void main();
