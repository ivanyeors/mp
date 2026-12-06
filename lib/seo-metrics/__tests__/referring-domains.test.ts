import { describe, expect, it } from "vitest";
import { parseReport } from "@/lib/seo-metrics/csv-import";
import { toBacklinkRows } from "@/lib/seo-metrics/ingest-bing";
import { referralBacklinks, type ReferralVisit } from "@/lib/seo-metrics/ingest-referrals";
import {
  backlinkKey,
  buildReferringDomains,
  isExcludedHost,
  LOST_AFTER_DAYS,
  mergeBacklinks,
  referringDomain,
  type BacklinkRecord,
  type StoredBacklink,
} from "@/lib/seo-metrics/referring-domains";

const PULL = "2026-12-07";
const WINDOW = { from: "2026-11-10", to: PULL };
const ORIGIN = "https://www.mpillow.com";

const link = (via: string, source_url: string, first_seen: string, last_seen: string): StoredBacklink => ({
  via,
  source_url,
  target_url: `${ORIGIN}/en-sg`,
  source_host: new URL(source_url).hostname,
  first_seen,
  last_seen,
});

const visit = (referrer_host: string, started_at: string, extra: Partial<ReferralVisit> = {}): ReferralVisit => ({
  started_at,
  referrer_host,
  entry_source: referrer_host,
  entry_medium: null,
  entry_click_id_kind: null,
  entry_app: null,
  landing_path: "/en-sg/shop",
  ...extra,
});

const freshPull = link("bing", "https://anchor-site.sg/post", "2026-01-05", PULL);

describe("referringDomain and isExcludedHost", () => {
  it("lower-cases and drops a leading www.", () => {
    expect(referringDomain(" WWW.Example.SG ")).toBe("example.sg");
    expect(referringDomain("blog.example.sg")).toBe("blog.example.sg");
  });

  it("never counts our own domains, payment, sign-in, webmail or AI assistants", () => {
    for (const host of [
      "mpillow.com",
      "www.mpillow.com",
      "custom.mpillow.com",
      "mpillow-sg.myshopify.com",
      "checkout.stripe.com",
      "www.paypal.com",
      "paynow.com.sg",
      "accounts.google.com",
      "mail.google.com",
      "outlook.live.com",
      "webmail.example.sg",
      "com.google.android.gm",
      "chatgpt.com",
      "www.perplexity.ai",
      "gemini.google.com",
      "claude.ai",
      "localhost",
      "",
    ]) {
      expect({ host, excluded: isExcludedHost(host) }).toEqual({ host, excluded: true });
    }
  });

  it("counts an ordinary site, including one whose name merely contains ours", () => {
    for (const host of ["www.sleepreview.sg", "blog.example.com", "notmpillow.com", "google.com"]) {
      expect({ host, excluded: isExcludedHost(host) }).toEqual({ host, excluded: false });
    }
  });
});

describe("buildReferringDomains", () => {
  it("counts a site once when Bing, the Search Console export and a referral visit all found it, listing all three", () => {
    const table = new Map<string, BacklinkRecord>();
    const put = (rows: BacklinkRecord[]) => rows.forEach((r) => table.set(`${r.via}\t${backlinkKey(r.source_url, r.target_url)}`, r));

    put(
      toBacklinkRows(
        [
          { source: "https://www.sleepreview.sg/best-pillows", target: `${ORIGIN}/en-sg`, anchor: "Mpillow" },
          { source: "https://www.sleepreview.sg/neck-guide", target: `${ORIGIN}/en-sg/shop`, anchor: "" },
        ],
        new Map(),
        "2026-11-30",
      ),
    );
    const csv = parseReport("Linking page,Last crawled\nhttps://sleepreview.sg/best-pillows,2026-11-20\n", {
      importDate: "2026-12-01",
    });
    if (!csv.ok || !csv.backlinks) throw new Error("the Links export did not parse");
    put(csv.backlinks);
    put(referralBacklinks([visit("SleepReview.sg", "2026-12-03T04:00:00Z")], ORIGIN));

    const report = buildReferringDomains([...table.values()], WINDOW);
    expect(report.live).toBe(1);
    expect(report.newInRange).toBe(1);
    expect(report.newDomains).toEqual([
      {
        domain: "sleepreview.sg",
        sources: ["bing", "gsc_csv", "referral"],
        firstSeen: "2026-11-20",
        sampleUrl: expect.stringMatching(/^https:\/\/(www\.)?sleepreview\.sg\/.+/),
      },
    ]);
    expect(report.bySource).toEqual([
      { source: "bing", live: 1, newInRange: 1 },
      { source: "gsc_csv", live: 1, newInRange: 1 },
      { source: "referral", live: 1, newInRange: 1 },
    ]);
  });

  it("leaves excluded hosts out of every count, even Bing rows stored before the filter", () => {
    const rows = [
      freshPull,
      link("bing", "https://custom.mpillow.com/old", "2026-11-20", PULL),
      link("bing", "https://checkout.stripe.com/c/pay", "2026-11-20", PULL),
      link("gsc_csv", "https://chatgpt.com/", "2026-11-20", PULL),
      link("referral", "https://accounts.google.com/", "2026-11-20", PULL),
      link("referral", "https://outlook.live.com/", "2026-11-20", PULL),
    ];
    const report = buildReferringDomains(rows, WINDOW);
    expect(report.live).toBe(1);
    expect(report.newInRange).toBe(0);
    expect(report.bySource.map((s) => s.live)).toEqual([1, 0, 0]);
  });

  it("does not call a link missing from one weekly pull lost, but does once it misses two", () => {
    const report = buildReferringDomains(
      [
        freshPull,
        link("bing", "https://one-miss.sg/a", "2026-06-01", "2026-11-30"),
        link("bing", "https://twelve-days.sg/a", "2026-06-01", "2026-11-25"),
        link("bing", "https://thirteen-days.sg/a", "2026-06-01", "2026-11-24"),
        link("bing", "https://two-misses.sg/a", "2026-06-01", "2026-11-23"),
      ],
      WINDOW,
    );
    expect(LOST_AFTER_DAYS).toBe(13);
    expect(report.latestBingPull).toBe(PULL);
    expect(report.lostDomains.map((d) => [d.domain, d.lostOn])).toEqual([
      ["thirteen-days.sg", "2026-11-24"],
      ["two-misses.sg", "2026-11-23"],
    ]);
    expect(report.live).toBe(3);
    expect(report.lostInRange).toBe(2);
  });

  it("does not call a returning link lost: the next pull gives it a new last_seen and keeps its first_seen", () => {
    const before = [freshPull, link("bing", "https://comeback.sg/a", "2026-09-01", "2026-11-16")];
    expect(buildReferringDomains(before, WINDOW).lostDomains.map((d) => d.domain)).toEqual(["comeback.sg"]);

    const returned = toBacklinkRows(
      [{ source: "https://comeback.sg/a", target: `${ORIGIN}/en-sg`, anchor: "" }],
      new Map([[backlinkKey("https://comeback.sg/a", `${ORIGIN}/en-sg`), "2026-09-01"]]),
      PULL,
    )[0]!;
    expect(returned).toMatchObject({ first_seen: "2026-09-01", last_seen: PULL });

    const after = buildReferringDomains([freshPull, returned], WINDOW);
    expect(after.lostDomains).toEqual([]);
    expect(after.newDomains).toEqual([]);
    expect(after.live).toBe(2);
  });

  it("keeps a site whose Bing links went but which another source saw afterwards, and loses one only seen before", () => {
    const report = buildReferringDomains(
      [
        freshPull,
        link("bing", "https://still-sends.sg/a", "2026-06-01", "2026-11-16"),
        link("referral", "https://still-sends.sg/", "2026-06-10", "2026-12-04"),
        link("bing", "https://gone.sg/a", "2026-06-01", "2026-11-16"),
        link("gsc_csv", "https://gone.sg/b", "2026-06-01", "2026-11-12"),
      ],
      WINDOW,
    );
    expect(report.lostDomains.map((d) => [d.domain, d.lostOn, d.sources])).toEqual([["gone.sg", "2026-11-16", ["bing", "gsc_csv"]]]);
    expect(report.live).toBe(2);
  });

  it("counts a site under a source only while that source still has a live link, and as new there by that source's first link", () => {
    const report = buildReferringDomains(
      [
        link("bing", "https://anchor-site.sg/post", "2026-01-05", "2026-12-01"),
        link("bing", "https://quiet-blog.sg/a", "2026-10-15", "2026-11-01"),
        link("referral", "https://quiet-blog.sg/", "2026-11-05", "2026-11-20"),
      ],
      { from: "2026-11-02", to: "2026-12-05" },
    );
    expect(report.latestBingPull).toBe("2026-12-01");
    expect(report.lostDomains).toEqual([]);
    expect(report.live).toBe(2);
    expect(report.newInRange).toBe(0);
    expect(report.bySource).toEqual([
      { source: "bing", live: 1, newInRange: 0 },
      { source: "gsc_csv", live: 0, newInRange: 0 },
      { source: "referral", live: 1, newInRange: 1 },
    ]);
  });

  it("ages Bing links by the last good Bing run when that pull returned none of them", () => {
    const rows = [link("bing", "https://faded.sg/a", "2026-06-01", "2026-11-20")];
    const window = { from: "2026-11-02", to: "2026-12-05" };

    const byLinksOnly = buildReferringDomains(rows, window);
    expect(byLinksOnly.latestBingPull).toBe("2026-11-20");
    expect(byLinksOnly.lostDomains).toEqual([]);

    const byRun = buildReferringDomains(rows, { ...window, bingOkOn: "2026-12-03" });
    expect(byRun.latestBingPull).toBe("2026-12-03");
    expect(byRun.lostDomains.map((d) => [d.domain, d.lostOn])).toEqual([["faded.sg", "2026-11-20"]]);
    expect(byRun.live).toBe(0);
    expect(byRun.bySource[0]).toEqual({ source: "bing", live: 0, newInRange: 0 });

    expect(buildReferringDomains(rows, { ...window, bingOkOn: "2026-11-01" }).latestBingPull).toBe("2026-11-20");
  });

  it("never loses a site known only from the export or referral visits", () => {
    const report = buildReferringDomains(
      [freshPull, link("gsc_csv", "https://old-csv.sg/a", "2025-01-01", "2025-02-01")],
      WINDOW,
    );
    expect(report.lostDomains).toEqual([]);
    expect(report.live).toBe(2);
  });

  it("counts a site as new only when its earliest link falls in the range, and lists the newest first", () => {
    const report = buildReferringDomains(
      [
        freshPull,
        link("bing", "https://late.sg/a", "2026-12-01", PULL),
        link("referral", "https://early.sg/", "2026-11-12", PULL),
        link("bing", "https://older.sg/a", "2026-11-12", PULL),
        link("gsc_csv", "https://older.sg/b", "2026-10-01", PULL),
      ],
      WINDOW,
    );
    expect(report.newDomains.map((d) => [d.domain, d.firstSeen])).toEqual([
      ["late.sg", "2026-12-01"],
      ["early.sg", "2026-11-12"],
    ]);
  });

  it("picks a linking page over a bare home page, and a real link over a referral, for the sample", () => {
    const report = buildReferringDomains(
      [
        link("referral", "https://sample.sg/", "2026-11-20", PULL),
        link("gsc_csv", "https://sample.sg/", "2026-11-20", PULL),
        link("gsc_csv", "https://sample.sg/review", "2026-11-20", "2026-12-01"),
      ],
      WINDOW,
    );
    expect(report.newDomains[0]!.sampleUrl).toBe("https://sample.sg/review");
  });

  it("returns empty totals when nothing is stored", () => {
    expect(buildReferringDomains([], WINDOW)).toMatchObject({ latestBingPull: null, live: 0, newInRange: 0, lostInRange: 0 });
  });
});

describe("mergeBacklinks", () => {
  const row = (first_seen: string, last_seen: string): BacklinkRecord => ({
    via: "gsc_csv",
    source_url: "https://a.sg/x",
    target_url: "",
    source_host: "a.sg",
    anchor: "",
    first_seen,
    last_seen,
  });
  const existing = new Map([[backlinkKey("https://a.sg/x", ""), { first_seen: "2026-11-01", last_seen: "2026-11-20" }]]);

  it("writes nothing when the dates are already covered", () => {
    expect(mergeBacklinks(existing, [row("2026-11-05", "2026-11-20")])).toEqual([]);
  });

  it("keeps the earliest first_seen and moves last_seen forward only", () => {
    expect(mergeBacklinks(existing, [row("2026-11-30", "2026-11-30")])).toEqual([row("2026-11-01", "2026-11-30")]);
    expect(mergeBacklinks(existing, [row("2026-10-01", "2026-10-01")])).toEqual([row("2026-10-01", "2026-11-20")]);
  });
});
