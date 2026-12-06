// Sample data for Analytics → Traffic & search → "Links, authority & site
// health": our own crawl of the sitemap (seo_site_audits), Bing's crawl report
// (seo_bing_crawl_issues), PageSpeed for the key pages (seo_page_speed), Bing's
// weekly searches for each tracked search (seo_keyword_metrics, with the
// tracked searches in seo_target_queries), and weekly Bing query and page
// stats plus Search Console query rows in seo_daily_metrics (search-visibility
// .mjs makes only Search Console's daily totals, so these add to it without
// clashing). It also stands in for seo_metric_rollup, summing seo_daily_metrics
// the way the SQL function does. Every URL state and figure here is made up.
//
// Scenario "empty-search" leaves all of it empty, as production looks before
// the first weekly runs.

const SITE = "https://www.mpillow.com";

function rng(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TRACKED = [
  "pillow for neck pain singapore",
  "best cervical pillow singapore",
  "customised pillow singapore",
  "custom pillow singapore",
  "neck support pillow singapore",
  "bolster for side sleepers singapore",
  "customisable bolster singapore",
  "tech neck pillow singapore",
];

function rollup({ p_source, p_dimension, p_from, p_to }, { tables }) {
  const sums = new Map();
  for (const r of tables.seo_daily_metrics ?? []) {
    if (r.source !== p_source || r.dimension !== p_dimension || r.date < p_from || r.date > p_to) continue;
    const s = sums.get(r.key) ?? { key: r.key, clicks: 0, impressions: 0, position_sum: 0 };
    s.clicks += r.clicks ?? 0;
    s.impressions += r.impressions ?? 0;
    s.position_sum += r.position_sum ?? 0;
    sums.set(r.key, s);
  }
  return [...sums.values()];
}

export default function seoHealth({ scenario, now }) {
  const rpc = { seo_metric_rollup: rollup };
  if (scenario === "empty-search") {
    return {
      tables: { seo_site_audits: [], seo_bing_crawl_issues: [], seo_page_speed: [], seo_keyword_metrics: [] },
      rpc,
    };
  }

  const ago = (days) => new Date(now.getTime() - days * 86400e3).toISOString();
  const sgDay = (days) => new Date(now.getTime() + 8 * 3600e3 - days * 86400e3).toISOString().slice(0, 10);
  const r = rng(1204);

  const audit = (path, over = {}) => ({
    url: `${SITE}${path}`,
    in_sitemap: true,
    status_code: 200,
    location: null,
    title: `${path.split("/").filter(Boolean).at(-1)?.replace(/-/g, " ") ?? "Home"} | Mpillow`,
    issues: [],
    audited_at: ago(1 + Math.floor(r() * 5)),
    attempted_at: ago(1),
    error: null,
    ...over,
  });
  const issue = (code, days, detail = "") => ({ code, detail, since: ago(days) });
  const noAlt = (n, days) => issue("img_alt_missing", days, `${n} image(s)`);

  const seo_site_audits = [
    audit("/en-US", { title: "Custom pillows fitted to you | Mpillow", issues: [noAlt(2, 20)] }),
    audit("/en-US/shop", { title: "Shop pillows and bolsters | Mpillow", issues: [noAlt(4, 20)] }),
    audit("/en-US/blog", {
      title: "Sleep and neck care journal | Mpillow",
      issues: [issue("broken_internal_links", 3, `${SITE}/en-US/blog/old-pillow-guide (404)`)],
    }),
    audit("/en-US/mp-config", { title: "Build your Mpillow | Mpillow", issues: [issue("h1_missing", 13), noAlt(1, 13)] }),
    audit("/en-US/mbolster-config", { title: "Build your Mbolster | Mpillow", issues: [noAlt(3, 6)] }),
    audit("/en-US/guides/neck-pain", { title: "Pillow for neck pain in Singapore | Mpillow" }),
    audit("/en-US/guides/cervical-pillow", { title: "Best cervical pillow in Singapore | Mpillow" }),
    audit("/en-US/guides/custom-pillow", {
      status_code: null,
      title: null,
      audited_at: null,
      attempted_at: ago(1),
      error: "The operation was aborted due to timeout",
    }),
    audit("/en-US/faq", { title: "Questions about Mpillow | Mpillow" }),
    audit("/en-US/about", { title: "About us | Mpillow", issues: [issue("hreflang_missing", 9, "zh-CN")] }),
    audit("/en-US/shop/ear-comfort-pad", { title: "Ear Comfort Pad | Mpillow", issues: [noAlt(1, 2)] }),
    audit("/en-US/blog/how-to-choose-a-pillow-for-side-sleepers-with-broad-shoulders", {
      title: "How to choose a pillow for side sleepers with broad shoulders, by a fitter | Mpillow",
      issues: [issue("title_too_long", 27, "83 characters"), noAlt(6, 27)],
    }),
    audit("/en-US/blog/old-pillow-guide", {
      status_code: 404,
      title: "Page not found | Mpillow",
      issues: [issue("http_status", 3, "404")],
    }),
    audit("/en-US/shop/slope-mattress", {
      status_code: 308,
      location: "/en-US/shop",
      title: null,
      issues: [issue("redirect", 16, "308 → /en-US/shop")],
    }),
    audit("/zh-CN", { title: "为你量身定制的枕头 | Mpillow" }),
    audit("/zh-CN/shop", { title: "选购枕头 | Mpillow", issues: [noAlt(4, 20)] }),
    audit("/zh-CN/mp-config", { title: "定制你的 Mpillow | Mpillow", issues: [issue("h1_missing", 13)] }),
    audit("/zh-CN/guides/neck-pain", { title: "新加坡颈痛枕头 | Mpillow" }),
    audit("/zh-CN/guides/cervical-pillow", { title: "best cervical pillow in Singapore | Mpillow " }),
    audit("/zh-CN/faq", { title: "Questions about Mpillow | Mpillow", issues: [issue("meta_description_missing", 9)] }),
  ];

  const crawl = (daysAgo, path, issues, http_code, in_links) => ({
    seen_on: sgDay(daysAgo),
    url: `${SITE}${path}`,
    http_code,
    issues,
    in_links,
  });
  const seo_bing_crawl_issues = [
    crawl(12, "/products/customised-pillow", ["Code4xx"], 404, 3),
    crawl(12, "/en-US/blog/sleep-tips", ["Code4xx"], 404, 1),
    crawl(5, "/products/customised-pillow", ["Code4xx"], 404, 3),
    crawl(5, "/blogs/news/best-pillow-for-neck-pain", ["Code301"], 301, 6),
    crawl(5, "/collections/all", ["Code301"], 301, 2),
    crawl(5, "/en-US/shop/cart", ["BlockedByRobotsTxt"], 200, 14),
  ];

  const KEY_PAGES = ["", "/shop", "/mp-config", "/mbolster-config", "/guides/neck-pain"];
  const speed = {
    "": [
      [0.78, 3200, 0.02, 2700, 190, 0.03],
      [0.84, 2900, 0.02, 2550, 180, 0.03],
      [0.91, 2450, 0.02, 2400, 170, 0.02],
    ],
    "/shop": [
      [0.64, 4100, 0.16, 3300, 240, 0.12],
      [0.66, 4000, 0.18, 3200, 250, 0.12],
      [0.62, 4300, 0.18, 3100, 260, 0.11],
    ],
    "/mp-config": [
      [0.45, 5600, 0.29, 4300, null, 0.27],
      [0.43, 5400, 0.31, 4200, null, 0.26],
      [0.41, 5200, 0.31, 4100, null, 0.26],
    ],
    "/mbolster-config": [
      [0.71, 3600, 0.08, null, null, null],
      [0.73, 3500, 0.08, null, null, null],
      [0.74, 3400, 0.07, null, null, null],
    ],
    "/guides/neck-pain": [
      [0.96, 1900, 0, 1800, 90, 0],
      [0.97, 1850, 0, 1750, 85, 0],
      [0.97, 1800, 0, 1700, 80, 0],
    ],
  };
  const seo_page_speed = KEY_PAGES.flatMap((path) =>
    speed[path].map(([score, lcp, cls, fLcp, fInp, fCls], i) => ({
      date: sgDay(16 - i * 7),
      url: `${SITE}/en-US${path}`,
      strategy: "mobile",
      lab_score: score,
      lab_lcp_ms: lcp,
      lab_cls: cls,
      lab_tbt_ms: Math.round(400 * (1 - score) * 3),
      field_lcp_ms: fLcp,
      field_inp_ms: fInp,
      field_cls: fCls,
      field_category: fLcp === null ? null : fLcp > 4000 ? "SLOW" : fLcp > 2500 ? "AVERAGE" : "FAST",
      lighthouse_version: "13.0.1",
    })),
  );

  const WEEKS = 106;
  const seo_daily_metrics = [];
  const bingQueries = TRACKED.slice(0, 6).concat(["mpillow", "pillow shop singapore", "orthopaedic pillow"]);
  const bingPages = ["", "/shop", "/guides/neck-pain", "/mp-config", "/blog", "/guides/cervical-pillow"];
  for (let w = WEEKS - 1; w >= 0; w--) {
    const date = sgDay(3 + w * 7);
    const growth = 1 + (WEEKS - w) / 60;
    bingQueries.forEach((key, i) => {
      const impressions = Math.round((140 / (i + 1)) * growth * (0.8 + r() * 0.4));
      const position = 3 + i * 1.6 + r() * 2;
      seo_daily_metrics.push({
        date,
        source: "bing_web",
        dimension: "query",
        key,
        clicks: Math.round(impressions * (0.05 / Math.sqrt(position / 3)) * (0.7 + r() * 0.6)),
        impressions,
        position_sum: position * impressions,
        extra: {},
        synced_at: ago(2),
      });
    });
    bingPages.forEach((path, i) => {
      const impressions = Math.round((180 / (i + 1)) * growth * (0.8 + r() * 0.4));
      const position = 4 + i * 1.3 + r() * 2;
      seo_daily_metrics.push({
        date,
        source: "bing_web",
        dimension: "page",
        key: `${SITE}/en-US${path}`,
        clicks: Math.round(impressions * 0.04 * (0.7 + r() * 0.6)),
        impressions,
        position_sum: position * impressions,
        extra: {},
        synced_at: ago(2),
      });
    });
    if (w < 53) {
      TRACKED.slice(0, 6).concat(["mpillow"]).forEach((key, i) => {
        const impressions = Math.round((900 / (i + 1)) * growth * (0.8 + r() * 0.4));
        const position = 4 + i * 1.2 + r() * 2;
        seo_daily_metrics.push({
          date,
          source: "gsc_web",
          dimension: "query",
          key,
          clicks: Math.round(impressions * 0.035 * (0.7 + r() * 0.6)),
          impressions,
          position_sum: position * impressions,
          extra: {},
          synced_at: ago(2),
        });
      });
    }
  }

  // Searches for "Searches close to page one": positions either side of 8–20,
  // one with too few impressions, over the four weeks to the latest stored day.
  const nearPageOne = [
    ["orthopedic pillow singapore", 9.4, 90],
    ["pillow for side sleepers", 12.8, 70],
    ["memory foam pillow singapore", 18.6, 55],
    ["cervical pillow for neck pain", 15.1, 40],
    ["ergonomic pillow singapore", 10.9, 30],
    ["pillow for shoulder pain", 19.7, 22],
    ["hotel pillow singapore", 13.3, 16],
    ["best pillow singapore", 21.5, 120],
    ["pillow shop near me", 7.2, 60],
    ["latex pillow", 11, 2],
  ];
  for (let w = 3; w >= 0; w--) {
    for (const [key, position, impressions] of nearPageOne) {
      const shown = Math.round(impressions * (0.85 + r() * 0.3));
      seo_daily_metrics.push({
        date: sgDay(3 + w * 7),
        source: "gsc_web",
        dimension: "query",
        key,
        clicks: Math.round(shown * 0.012 * (0.5 + r())),
        impressions: shown,
        position_sum: position * shown,
        extra: {},
        synced_at: ago(2),
      });
    }
  }

  const seo_keyword_metrics = [];
  TRACKED.slice(0, 7).forEach((keyword, i) => {
    const weeks = i === 6 ? 3 : 20;
    for (let w = weeks - 1; w >= 0; w--) {
      const impressions = Math.round((420 / (i + 1)) * (1 + (weeks - w) / 40) * (0.85 + r() * 0.3));
      seo_keyword_metrics.push({
        date: sgDay(5 + w * 7),
        keyword,
        source: "bing",
        country: "sg",
        language: "en-SG",
        impressions,
        broad_impressions: impressions * 3,
        synced_at: ago(5),
      });
    }
  });

  return {
    tables: {
      seo_site_audits,
      seo_bing_crawl_issues,
      seo_page_speed,
      seo_keyword_metrics,
      seo_daily_metrics,
      seo_target_queries: TRACKED.map((query, i) => ({ query, created_by: "seed", created_at: ago(60 - i) })),
      seo_source_runs: [
        { source: "bing", ran_at: ago(5), ok_at: ago(5), note: null },
        { source: "pagespeed", ran_at: ago(2), ok_at: ago(2), note: null },
      ],
    },
    rpc,
  };
}
