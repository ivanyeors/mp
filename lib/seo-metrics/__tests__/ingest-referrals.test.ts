import { describe, expect, it } from "vitest";
import { parseReport } from "@/lib/seo-metrics/csv-import";
import {
  referralBacklinks,
  runReferralIngest,
  saveBacklinks,
  type ReferralStore,
  type ReferralVisit,
} from "@/lib/seo-metrics/ingest-referrals";
import { backlinkKey, type BacklinkRecord } from "@/lib/seo-metrics/referring-domains";
import type { SourceRun } from "@/lib/seo-metrics/source-runs";

const ORIGIN = "https://www.mpillow.com";

const visit = (referrer_host: string | null, started_at: string, extra: Partial<ReferralVisit> = {}): ReferralVisit => ({
  started_at,
  referrer_host,
  entry_source: referrer_host,
  entry_medium: null,
  entry_click_id_kind: null,
  entry_app: null,
  landing_path: "/en-US/shop",
  ...extra,
});

function memoryStore(visits: ReferralVisit[], opts: { lastRun?: SourceRun; stored?: BacklinkRecord[] } = {}) {
  const table = new Map<string, BacklinkRecord>();
  const asked: (string | null)[] = [];
  const deleteCalls: string[][] = [];
  const runs: SourceRun[] = opts.lastRun ? [opts.lastRun] : [];
  let upserts = 0;
  const store: ReferralStore = {
    async last(source) {
      return runs.filter((r) => r.source === source).at(-1) ?? null;
    },
    async record(run) {
      runs.push(run);
    },
    async storedHosts() {
      return [...table.values()].map((r) => r.source_host);
    },
    async deleteHosts(hosts) {
      deleteCalls.push(hosts);
      const doomed = [...table].filter(([, r]) => hosts.includes(r.source_host));
      for (const [key] of doomed) table.delete(key);
      return doomed.length;
    },
    async seen(via) {
      return new Map(
        [...table.values()].filter((r) => r.via === via).map((r) => [backlinkKey(r.source_url, r.target_url), r]),
      );
    },
    async upsert(rows) {
      upserts += rows.length;
      for (const r of rows) table.set(`${r.via}\t${backlinkKey(r.source_url, r.target_url)}`, { ...r });
    },
    async referralVisits(sinceIso) {
      asked.push(sinceIso);
      return visits.filter((v) => !sinceIso || v.started_at >= sinceIso);
    },
  };
  for (const r of opts.stored ?? []) table.set(`${r.via}\t${backlinkKey(r.source_url, r.target_url)}`, { ...r });
  return { store, table, asked, runs, deleteCalls, upserts: () => upserts };
}

const stored = (via: BacklinkRecord["via"], source_host: string, last_seen: string): BacklinkRecord => ({
  via,
  source_url: `https://${source_host}/page`,
  target_url: `${ORIGIN}/`,
  source_host,
  anchor: "",
  first_seen: "2026-10-01",
  last_seen,
});

describe("referralBacklinks", () => {
  it("keeps only referral-channel visits from real sites, with first and last visit dates in Singapore time", () => {
    const rows = referralBacklinks(
      [
        visit("www.sleepreview.sg", "2026-11-20T17:30:00Z"),
        visit("www.sleepreview.sg", "2026-12-02T03:00:00Z"),
        visit("www.sleepreview.sg", "2026-11-25T03:00:00Z", { landing_path: "/en-US/mp-config" }),
        visit("www.google.com", "2026-12-01T03:00:00Z"),
        visit("l.instagram.com", "2026-12-01T03:00:00Z"),
        visit("chatgpt.com", "2026-12-01T03:00:00Z"),
        visit("checkout.stripe.com", "2026-12-01T03:00:00Z"),
        visit("mail.google.com", "2026-12-01T03:00:00Z"),
        visit("custom.mpillow.com", "2026-12-01T03:00:00Z"),
        visit("forum.example.com", "2026-12-01T03:00:00Z", { entry_medium: "cpc", entry_source: "forum" }),
        visit(null, "2026-12-01T03:00:00Z", { entry_source: "Direct" }),
      ],
      ORIGIN,
    );
    expect(rows).toEqual([
      {
        via: "referral",
        source_url: "https://www.sleepreview.sg/",
        target_url: `${ORIGIN}/en-US/shop`,
        source_host: "www.sleepreview.sg",
        anchor: "",
        first_seen: "2026-11-21",
        last_seen: "2026-12-02",
      },
      {
        via: "referral",
        source_url: "https://www.sleepreview.sg/",
        target_url: `${ORIGIN}/en-US/mp-config`,
        source_host: "www.sleepreview.sg",
        anchor: "",
        first_seen: "2026-11-25",
        last_seen: "2026-11-25",
      },
    ]);
  });

  it("leaves the landing page blank when the visit has none or it is not a path on our site", () => {
    const rows = referralBacklinks(
      [
        visit("a.example.com", "2026-12-01T03:00:00Z", { landing_path: null }),
        visit("b.example.com", "2026-12-01T03:00:00Z", { landing_path: "//evil.example/x" }),
      ],
      ORIGIN,
    );
    expect(rows.map((r) => r.target_url)).toEqual(["", ""]);
  });
});

describe("runReferralIngest", () => {
  const visits = [visit("www.sleepreview.sg", "2026-11-20T03:00:00Z"), visit("forum.example.com", "2026-12-03T03:00:00Z")];
  const NOW = "2026-12-04T22:00:00.000Z";

  it("reads every visit the first time, then only from the start of the day it last read", async () => {
    const m = memoryStore(visits);
    expect(await runReferralIngest(m.store, { origin: ORIGIN, now: NOW })).toEqual({
      ok: true,
      visits: 2,
      links: 2,
      written: 2,
      purged: 0,
    });
    expect(await runReferralIngest(m.store, { origin: ORIGIN, now: NOW })).toEqual({
      ok: true,
      visits: 0,
      links: 0,
      written: 0,
      purged: 0,
    });
    expect(m.asked).toEqual([null, "2026-12-04T16:00:00.000Z"]);
  });

  it("after a month with no referral visits, reads only since the last run, not since the last visit", async () => {
    const m = memoryStore([], {
      stored: [stored("referral", "www.sleepreview.sg", "2026-10-31")],
      lastRun: { source: "referrals", ran_at: "2026-12-01T22:00:00.000Z", ok_at: "2026-12-01T22:00:00.000Z", note: null },
    });
    await runReferralIngest(m.store, { origin: ORIGIN, now: "2026-12-02T22:00:00.000Z" });
    expect(m.asked).toEqual(["2026-12-01T16:00:00.000Z"]);
  });

  it("after a failed run, reads again from the last good run, so a link a half-written run missed is still saved", async () => {
    const m = memoryStore([visit("forum.example.com", "2026-11-20T03:00:00Z"), visit("www.sleepreview.sg", "2026-11-30T03:00:00Z")], {
      stored: [{ ...stored("referral", "www.sleepreview.sg", "2026-11-30"), source_url: "https://www.sleepreview.sg/", target_url: `${ORIGIN}/en-US/shop` }],
      lastRun: { source: "referrals", ran_at: "2026-12-01T22:00:00.000Z", ok_at: "2026-11-10T22:00:00.000Z", note: "seo_backlinks upsert: timeout" },
    });
    await runReferralIngest(m.store, { origin: ORIGIN, now: "2026-12-02T22:00:00.000Z" });
    expect(m.asked).toEqual(["2026-11-10T16:00:00.000Z"]);
    expect([...m.table.values()].map((r) => r.source_host).sort()).toEqual(["forum.example.com", "www.sleepreview.sg"]);
  });

  it("reads every visit again when no run has ever succeeded", async () => {
    const m = memoryStore([], {
      lastRun: { source: "referrals", ran_at: "2026-12-01T22:00:00.000Z", ok_at: null, note: "boom" },
    });
    await runReferralIngest(m.store, { origin: ORIGIN, now: "2026-12-02T22:00:00.000Z" });
    expect(m.asked).toEqual([null]);
  });

  it("records each run, keeping the last good time when a run fails", async () => {
    const m = memoryStore(visits);
    await runReferralIngest(m.store, { origin: ORIGIN, now: NOW });
    m.store.referralVisits = async () => {
      throw new Error("analytics_visits read: timeout");
    };
    expect(await runReferralIngest(m.store, { origin: ORIGIN, now: "2026-12-05T22:00:00.000Z" })).toEqual({
      ok: false,
      error: "analytics_visits read: timeout",
    });
    expect(m.runs).toEqual([
      { source: "referrals", ran_at: NOW, ok_at: NOW, note: null },
      { source: "referrals", ran_at: "2026-12-05T22:00:00.000Z", ok_at: NOW, note: "analytics_visits read: timeout" },
    ]);
  });

  it("changes nothing when run again over the same visits", async () => {
    const m = memoryStore(visits);
    await runReferralIngest(m.store, { origin: ORIGIN, now: NOW });
    const before = JSON.stringify([...m.table]);
    const writes = m.upserts();
    await runReferralIngest(m.store, { origin: ORIGIN, now: NOW });
    expect(JSON.stringify([...m.table])).toBe(before);
    expect(m.upserts()).toBe(writes);
  });

  it("moves last_seen forward and keeps first_seen when the site sends another visitor", async () => {
    const m = memoryStore([...visits, visit("www.sleepreview.sg", "2026-12-04T03:00:00Z")]);
    await runReferralIngest(m.store, { origin: ORIGIN, now: NOW });
    expect(m.table.get(`referral\t${backlinkKey("https://www.sleepreview.sg/", `${ORIGIN}/en-US/shop`)}`)).toMatchObject({
      first_seen: "2026-11-20",
      last_seen: "2026-12-04",
    });
  });

  it("deletes stored links from every source whose site is now excluded, and only those", async () => {
    const m = memoryStore([], {
      stored: [
        stored("bing", "www.sleepreview.sg", "2026-12-01"),
        stored("bing", "checkout.stripe.com", "2026-12-01"),
        stored("gsc_csv", "mail.yahoo.com", "2026-12-01"),
        stored("referral", "com.google.android.gm", "2026-12-01"),
        stored("referral", "forum.example.com", "2026-12-01"),
        stored("gsc_csv", "blog.example.org", "2026-12-01"),
        stored("referral", "pillows.example.net", "2026-12-01"),
      ],
    });
    const result = await runReferralIngest(m.store, { origin: ORIGIN, now: NOW });
    expect(result).toMatchObject({ ok: true, purged: 3 });
    expect(m.deleteCalls).toEqual([["checkout.stripe.com", "mail.yahoo.com", "com.google.android.gm"]]);
    expect([...m.table.values()].map((r) => r.source_host)).toEqual([
      "www.sleepreview.sg",
      "forum.example.com",
      "blog.example.org",
      "pillows.example.net",
    ]);
  });

  it("asks for no delete when nothing stored is excluded", async () => {
    const m = memoryStore(visits);
    await runReferralIngest(m.store, { origin: ORIGIN, now: NOW });
    expect(m.deleteCalls).toEqual([]);
  });

  it("refuses to delete when most stored sites would go, which means the exclusion rule broke", async () => {
    const m = memoryStore([], {
      stored: [
        ...Array.from({ length: 11 }, (_, i) => stored("bing", `mail.site${i}.example`, "2026-12-01")),
        stored("bing", "www.sleepreview.sg", "2026-12-01"),
      ],
    });
    const result = await runReferralIngest(m.store, { origin: ORIGIN, now: NOW });
    expect(result).toEqual({ ok: false, error: "refused to delete links from 11 of 12 sites: check isExcludedHost" });
    expect(m.deleteCalls).toEqual([]);
    expect(m.table.size).toBe(12);
  });

  it("refuses even a few deletes when they would be most of the stored sites", async () => {
    const m = memoryStore([], {
      stored: [
        stored("bing", "checkout.stripe.com", "2026-12-01"),
        stored("gsc_csv", "mail.yahoo.com", "2026-12-01"),
        stored("bing", "www.sleepreview.sg", "2026-12-01"),
      ],
    });
    expect(await runReferralIngest(m.store, { origin: ORIGIN, now: NOW })).toEqual({
      ok: false,
      error: "refused to delete links from 2 of 3 sites: check isExcludedHost",
    });
    expect(m.deleteCalls).toEqual([]);
  });
});

describe("uploading a Search Console Links export", () => {
  const CSV = "Linking page,Last crawled\nhttps://www.sleepreview.sg/best-pillows,2026-11-28\nhttps://blog.example.com/neck,\n";
  const upload = async (store: ReferralStore, importDate: string) => {
    const parsed = parseReport(CSV, { importDate });
    if (!parsed.ok || !parsed.backlinks) throw new Error("did not parse");
    return saveBacklinks(store, "gsc_csv", parsed.backlinks);
  };

  it("changes nothing when the same file is uploaded again", async () => {
    const m = memoryStore([]);
    expect(await upload(m.store, "2026-12-05")).toBe(2);
    const before = JSON.stringify([...m.table]);
    expect(await upload(m.store, "2026-12-05")).toBe(0);
    expect(JSON.stringify([...m.table])).toBe(before);
  });

  it("keeps first_seen and only moves last_seen to a later import date", async () => {
    const m = memoryStore([]);
    await upload(m.store, "2026-12-05");
    await upload(m.store, "2026-12-12");
    await upload(m.store, "2026-12-08");
    expect([...m.table.values()].map((r) => [r.source_url, r.first_seen, r.last_seen])).toEqual([
      ["https://www.sleepreview.sg/best-pillows", "2026-11-28", "2026-12-12"],
      ["https://blog.example.com/neck", "2026-12-05", "2026-12-12"],
    ]);
  });
});
