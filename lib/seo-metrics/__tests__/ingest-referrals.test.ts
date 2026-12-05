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

function memoryStore(visits: ReferralVisit[]) {
  const table = new Map<string, BacklinkRecord>();
  const asked: (string | null)[] = [];
  let upserts = 0;
  const store: ReferralStore = {
    async seen(via) {
      return new Map(
        [...table.values()].filter((r) => r.via === via).map((r) => [backlinkKey(r.source_url, r.target_url), r]),
      );
    },
    async upsert(rows) {
      upserts += rows.length;
      for (const r of rows) table.set(`${r.via}\t${backlinkKey(r.source_url, r.target_url)}`, { ...r });
    },
    async latestReferral() {
      const dates = [...table.values()].filter((r) => r.via === "referral").map((r) => r.last_seen).sort();
      return dates.at(-1) ?? null;
    },
    async referralVisits(sinceIso) {
      asked.push(sinceIso);
      return visits.filter((v) => !sinceIso || v.started_at >= sinceIso);
    },
  };
  return { store, table, asked, upserts: () => upserts };
}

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

  it("reads every visit the first time, then only from the start of the latest day it stored", async () => {
    const m = memoryStore(visits);
    expect(await runReferralIngest(m.store, { origin: ORIGIN })).toEqual({ ok: true, visits: 2, links: 2, written: 2 });
    expect(await runReferralIngest(m.store, { origin: ORIGIN })).toEqual({ ok: true, visits: 1, links: 1, written: 0 });
    expect(m.asked).toEqual([null, "2026-12-02T16:00:00.000Z"]);
  });

  it("changes nothing when run again over the same visits", async () => {
    const m = memoryStore(visits);
    await runReferralIngest(m.store, { origin: ORIGIN });
    const before = JSON.stringify([...m.table]);
    const writes = m.upserts();
    await runReferralIngest(m.store, { origin: ORIGIN });
    expect(JSON.stringify([...m.table])).toBe(before);
    expect(m.upserts()).toBe(writes);
  });

  it("moves last_seen forward and keeps first_seen when the site sends another visitor", async () => {
    const m = memoryStore([...visits, visit("www.sleepreview.sg", "2026-12-04T03:00:00Z")]);
    await runReferralIngest(m.store, { origin: ORIGIN });
    expect(m.table.get(`referral\t${backlinkKey("https://www.sleepreview.sg/", `${ORIGIN}/en-US/shop`)}`)).toMatchObject({
      first_seen: "2026-11-20",
      last_seen: "2026-12-04",
    });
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
