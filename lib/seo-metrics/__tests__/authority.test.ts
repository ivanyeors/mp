import { readFileSync } from "node:fs";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  buildAuthority,
  drFigure,
  drSeries,
  MAX_COMPETITORS,
  validateCompetitor,
  type AuthoritySnapshot,
} from "@/lib/seo-metrics/authority";

const snap = (date: string, target: string, value: number, extra: Partial<AuthoritySnapshot> = {}): AuthoritySnapshot => ({
  date,
  provider: "ahrefs",
  target,
  metric: "domain_rating",
  version: "dr3",
  value,
  ...extra,
});

const OURS = [
  snap("2026-10-26", "mpillow.com", 19),
  snap("2026-11-02", "mpillow.com", 20),
  snap("2026-11-09", "mpillow.com", 21),
  snap("2026-11-16", "mpillow.com", 22),
  snap("2026-11-23", "mpillow.com", 22.5),
  snap("2026-11-30", "mpillow.com", 23.4),
];

describe("drSeries and drFigure", () => {
  it("reads only Ahrefs' Domain Rating at the pinned version for that target, oldest first", () => {
    const series = drSeries(
      [
        ...OURS.slice().reverse(),
        snap("2026-11-30", "mpillow.com", 99, { version: "dr4" }),
        snap("2026-11-30", "mpillow.com", 98, { metric: "url_rating" }),
        snap("2026-11-30", "mpillow.com", 97, { provider: "other" }),
        snap("2026-11-30", "rival.sg", 50),
      ],
      "mpillow.com",
    );
    expect(series.map((p) => p.value)).toEqual([19, 20, 21, 22, 22.5, 23.4]);
  });

  it("compares the latest figure with the latest one at least 28 days older", () => {
    expect(drFigure(drSeries(OURS, "mpillow.com"))).toEqual({ current: 23.4, date: "2026-11-30", change: 3.4 });
  });

  it("gives no change when there is nothing 28 days older, and nothing at all with no rows", () => {
    expect(drFigure(drSeries(OURS.slice(3), "mpillow.com"))).toEqual({ current: 23.4, date: "2026-11-30", change: null });
    expect(drFigure([])).toEqual({ current: null, date: null, change: null });
  });
});

describe("buildAuthority", () => {
  it("keeps our trend inside the range and ranks competitors by Domain Rating, waiting ones last", () => {
    const report = buildAuthority(
      [...OURS, snap("2026-11-30", "rival.sg", 61.7), snap("2026-10-30", "rival.sg", 60.8), snap("2026-11-30", "small.sg", 8.3)],
      {
        from: "2026-11-09",
        to: "2026-12-05",
        competitors: [
          { domain: "new.sg", label: null },
          { domain: "small.sg", label: "Small" },
          { domain: "rival.sg", label: "Rival" },
        ],
      },
    );
    expect(report.own).toMatchObject({ domain: "mpillow.com", current: 23.4, change: 3.4 });
    expect(report.own.series.map((p) => p.date)).toEqual(["2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"]);
    expect(report.competitors).toEqual([
      { domain: "rival.sg", label: "Rival", current: 61.7, date: "2026-11-30", change: 0.9, overLimit: false },
      { domain: "small.sg", label: "Small", current: 8.3, date: "2026-11-30", change: null, overLimit: false },
      { domain: "new.sg", label: null, current: null, date: null, change: null, overLimit: false },
    ]);
  });

  it("marks the competitors added after the first 20 as over the limit, since the weekly run does not ask for them", () => {
    const tracked = Array.from({ length: 22 }, (_, i) => ({ domain: `rival${String(i).padStart(2, "0")}.sg`, label: null }));
    const report = buildAuthority([snap("2026-11-30", "rival21.sg", 70)], { from: "2026-11-09", to: "2026-12-05", competitors: tracked });
    expect(report.competitors.filter((c) => c.overLimit).map((c) => c.domain)).toEqual(["rival21.sg", "rival20.sg"]);
  });
});

describe("validateCompetitor", () => {
  const check = new RegExp(
    /domain ~ '([^']+)'/.exec(
      readFileSync(new URL("../../../supabase/migrations/20261204100000_seo_free_sources.sql", import.meta.url), "utf8"),
    )![1]!,
  );

  it("stores the bare lower-case host without www., from a host or a full address", () => {
    for (const [input, domain] of [
      ["rival.sg", "rival.sg"],
      ["  WWW.Rival.com.SG ", "rival.com.sg"],
      ["https://www.rival.com.sg/shop/pillows?ref=1", "rival.com.sg"],
      ["http://shop.rival.sg", "shop.rival.sg"],
      ["rival.sg/about", "rival.sg"],
    ]) {
      expect(validateCompetitor({ domain: input! }, [])).toEqual({ ok: true, value: { domain, label: null } });
    }
  });

  it("rejects what is not a website, and our own domain", () => {
    for (const input of [
      "",
      "   ",
      "localhost",
      "1.2.3.4",
      "not a domain",
      "-rival.sg",
      "rival..sg",
      "javascript:alert(1)",
      "mpillow.com",
      "https://www.mpillow.com/en-sg",
      "custom.mpillow.com",
      `${"a".repeat(250)}.com`,
    ]) {
      const r = validateCompetitor({ domain: input }, []);
      expect({ input, ok: r.ok }).toEqual({ input, ok: false });
    }
    const own = validateCompetitor({ domain: "www.mpillow.com" }, []);
    expect(!own.ok && own.error).toMatch(/our own site/);
  });

  it("tidies the optional name and refuses a long one", () => {
    expect(validateCompetitor({ domain: "rival.sg", label: "  Rival   Sleep " }, [])).toEqual({
      ok: true,
      value: { domain: "rival.sg", label: "Rival Sleep" },
    });
    expect(validateCompetitor({ domain: "rival.sg", label: "x".repeat(61) }, []).ok).toBe(false);
  });

  it("allows at most 20 active competitors, but lets one already tracked be saved again", () => {
    const twenty = Array.from({ length: MAX_COMPETITORS }, (_, i) => `rival${i}.sg`);
    const blocked = validateCompetitor({ domain: "one-more.sg" }, twenty);
    expect(blocked.ok).toBe(false);
    expect(!blocked.ok && blocked.error).toMatch(/at most 20/);
    expect(validateCompetitor({ domain: "rival3.sg", label: "Renamed" }, twenty).ok).toBe(true);
    expect(validateCompetitor({ domain: "one-more.sg" }, twenty.slice(1)).ok).toBe(true);
  });

  it("only ever accepts a domain the table's check constraint takes", () => {
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.domain(), fc.webUrl()), (input) => {
        const r = validateCompetitor({ domain: input }, []);
        if (!r.ok) return true;
        return check.test(r.value.domain) && r.value.domain === r.value.domain.toLowerCase() && !r.value.domain.startsWith("www.");
      }),
    );
  });
});
