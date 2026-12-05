// Sample data for Analytics → Traffic & search → "Links, authority & site
// health": Ahrefs' free Domain Rating for us and a few competitors
// (seo_authority_snapshots, seo_competitors) and the links into our pages
// (seo_backlinks) from Bing, a Search Console Links export and referral
// visits. Every domain is a made-up *.example name and every figure is
// invented; dates are relative to now so each range has new and lost sites.
//
// Scenarios: "empty-links" leaves all three tables empty, as production looks
// before the first weekly run. "links-error" stores a link with no host, so the
// referring-domains read fails and the panel shows its error with Try again.
// "referral-run-failed" keeps the links but records the daily referral job's
// last run as failed, so the panel shows its warning.

const SITE = "https://www.mpillow.com";

export default function seoLinks({ scenario, now }) {
  if (scenario === "empty-links") {
    return { tables: { seo_authority_snapshots: [], seo_competitors: [], seo_backlinks: [] } };
  }

  const day = (daysAgo) => new Date(now.getTime() - daysAgo * 86400e3).toISOString().slice(0, 10);

  // Weekly Ahrefs runs, the newest three days ago, for 30 weeks.
  const weeks = Array.from({ length: 30 }, (_, i) => 3 + 7 * (29 - i));
  const drLine = (target, start, end, wobble) =>
    weeks.map((daysAgo, i) => ({
      date: day(daysAgo),
      provider: "ahrefs",
      target,
      metric: "domain_rating",
      version: "dr3",
      value: Math.round((start + ((end - start) * i) / (weeks.length - 1) + wobble * Math.sin(i / 2)) * 10) / 10,
    }));

  const competitors = [
    { domain: "dreamfit.example", label: "DreamFit", active: true, created_at: `${day(200)}T02:00:00Z` },
    { domain: "neckcare.example", label: "NeckCare", active: true, created_at: `${day(200)}T02:00:00Z` },
    { domain: "sleepstudio.example", label: null, active: true, created_at: `${day(150)}T02:00:00Z` },
    { domain: "newrival.example", label: "New Rival", active: true, created_at: `${day(1)}T02:00:00Z` },
  ];

  // Bing's weekly pull, the newest two days ago. A link Bing has not listed
  // for two pulls (13+ days before the newest) is lost.
  const pull = 2;
  const link = (via, source_url, first, last, target = "/en-US", anchor = "") => ({
    via,
    source_url,
    target_url: target === null ? "" : `${SITE}${target}`,
    source_host: new URL(source_url).hostname,
    anchor,
    first_seen: day(first),
    last_seen: day(last),
  });

  if (scenario === "links-error") {
    return { tables: { seo_backlinks: [link("bing", "https://broken.example/", 9, pull)].map((r) => ({ ...r, source_host: null })) } };
  }

  const backlinks = [
    // One site found by all three sources: counts once.
    link("bing", "https://www.sleepreview.example/best-pillows-singapore", 40, pull, "/en-US", "Mpillow"),
    link("gsc_csv", "https://www.sleepreview.example/best-pillows-singapore", 45, 6, null),
    link("referral", "https://www.sleepreview.example/", 38, 1, "/en-US/shop"),
    // Live Bing links, some new this month.
    link("bing", "https://kopi-and-bed.example/2026/11/custom-pillow-review", 9, pull, "/en-US/mp-config", "custom pillow"),
    link("bing", "https://sgparents.example/forum/neck-support-pillows", 16, pull, "/en-US/guides/neck-pain"),
    link("bing", "https://physio-notes.example/articles/pillow-height", 120, pull, "/en-US/guides/cervical-pillow"),
    link("bing", "https://homeandliving.example/bedroom/gift-ideas", 220, pull, "/en-US/shop"),
    link("bing", "https://blog.ergonomics.example/sleep-setup", 65, pull, "/en-US"),
    // Lost: Bing stopped listing them.
    link("bing", "https://giftguide2025.example/for-dad", 180, 30, "/en-US/shop"),
    link("bing", "https://oldforum.example/thread/8812", 260, 51, "/en-US"),
    link("bing", "https://deals-roundup.example/sleep", 70, 16, "/en-US/shop"),
    // Bing lost it, but it still sends visitors: not lost.
    link("bing", "https://still-sends.example/links", 140, 23, "/en-US"),
    link("referral", "https://still-sends.example/", 130, 4, "/en-US"),
    // From the Search Console Links export only.
    link("gsc_csv", "https://community.example/t/which-pillow-for-side-sleepers", 25, 6, null),
    link("gsc_csv", "https://pillowtalk-blog.example/posts/measuring-your-neck", 80, 6, null),
    link("gsc_csv", "https://www.directory-sg.example/", 300, 6, null),
    // From referral visits only.
    link("referral", "https://newsletter-sg.example/", 12, 12, "/en-US/guides/custom-pillow"),
    link("referral", "https://coupons.example/", 75, 33, "/en-US/shop"),
    // Never referring domains: our own site, payment, AI assistants.
    link("bing", "https://custom.mpillow.com/blogs/news", 300, pull),
    link("referral", "https://checkout.stripe.com/", 20, 1, "/en-US/checkout"),
    link("gsc_csv", "https://chatgpt.com/", 10, 6, null),
  ];

  return {
    tables: {
      seo_competitors: competitors,
      seo_authority_snapshots: [
        ...drLine("mpillow.com", 6.2, 11.4, 0.3),
        ...drLine("dreamfit.example", 38.1, 40.6, 0.4),
        ...drLine("neckcare.example", 23.5, 21.9, 0.2),
        ...drLine("sleepstudio.example", 12, 14.3, 0.3),
      ],
      seo_backlinks: backlinks,
      seo_source_runs: [
        scenario === "referral-run-failed"
          ? {
              source: "referrals",
              ran_at: new Date(now.getTime() - 3600e3).toISOString(),
              ok_at: new Date(now.getTime() - 4 * 86400e3).toISOString(),
              note: "refused to delete links from 3 of 4 sites: check isExcludedHost",
            }
          : { source: "referrals", ran_at: new Date(now.getTime() - 3600e3).toISOString(), ok_at: new Date(now.getTime() - 3600e3).toISOString(), note: null },
      ],
    },
  };
}
