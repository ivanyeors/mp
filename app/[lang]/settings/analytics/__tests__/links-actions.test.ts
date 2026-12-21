import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  active: [] as { domain: string; label: string | null }[],
  backlinks: [] as Record<string, string>[],
  bingRun: null as { source: string; ran_at: string; ok_at: string | null; note: string | null } | null,
  referralRun: null as { source: string; ran_at: string; ok_at: string | null; note: string | null } | null,
  upserts: [] as unknown[],
  deletes: [] as string[],
  admins: 0,
}));

vi.mock("@/lib/auth/admin", () => ({
  assertAdmin: vi.fn(async () => {
    h.admins++;
    return { email: "owner@example.com" };
  }),
}));
vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from: (table: string) => ({
      select: () =>
        table === "seo_backlinks"
          ? { order: () => ({ order: () => ({ order: () => ({ range: async () => ({ data: h.backlinks, error: null }) }) }) }) }
          : table === "seo_source_runs"
            ? {
                eq: (_column: string, source: string) => ({
                  maybeSingle: async () => ({ data: source === "bing" ? h.bingRun : source === "referrals" ? h.referralRun : null, error: null }),
                }),
              }
            : { eq: () => ({ order: () => ({ order: async () => ({ data: h.active, error: null }) }) }) },
      upsert: async (row: unknown, opts: unknown) => {
        h.upserts.push([row, opts]);
        return { error: null };
      },
      delete: () => ({
        eq: async (_column: string, value: string) => {
          h.deletes.push(value);
          return { error: null };
        },
      }),
    }),
  }),
}));

const { addCompetitor, getReferringDomains, removeCompetitor } = await import("../links-actions");

describe("links actions", () => {
  beforeEach(() => {
    h.active = [];
    h.backlinks = [];
    h.bingRun = null;
    h.upserts = [];
    h.deletes = [];
    h.admins = 0;
  });

  it("checks the Analytics permission first in every action, and Analytics Edit before a change", () => {
    const source = readFileSync(new URL("../links-actions.ts", import.meta.url), "utf8");
    const actions = [...source.matchAll(/export async function (\w+).*\{\n\s*(.*)/g)];
    expect(actions.map(([, name, first]) => ({ name, first }))).toEqual([
      { name: "getAuthority", first: 'await assertAdmin("analytics");' },
      { name: "addCompetitor", first: 'await assertAdmin("analytics-edit");' },
      { name: "removeCompetitor", first: 'await assertAdmin("analytics-edit");' },
      { name: "getReferringDomains", first: 'await assertAdmin("analytics");' },
    ]);
  });

  it("stores a competitor as its bare host, active, replacing an earlier row for it", async () => {
    expect(await addCompetitor({ domain: "https://www.Rival.sg/shop", label: " Rival " })).toEqual({ ok: true });
    expect(h.upserts).toEqual([[{ domain: "rival.sg", label: "Rival", active: true }, { onConflict: "domain" }]]);
    expect(h.admins).toBe(1);
  });

  it("refuses a 21st competitor and our own site without writing", async () => {
    h.active = Array.from({ length: 20 }, (_, i) => ({ domain: `rival${i}.sg`, label: null }));
    expect((await addCompetitor({ domain: "one-more.sg" })).ok).toBe(false);
    h.active = [];
    expect((await addCompetitor({ domain: "www.mpillow.com" })).ok).toBe(false);
    expect(h.upserts).toEqual([]);
  });

  it("removes by the same bare host, and ignores what is not a domain", async () => {
    expect(await removeCompetitor("WWW.rival.sg")).toEqual({ ok: true });
    expect((await removeCompetitor("javascript:alert(1)")).ok).toBe(false);
    expect(h.deletes).toEqual(["rival.sg"]);
  });

  describe("getReferringDomains", () => {
    beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-05T04:00:00Z") }));
    afterEach(() => vi.useRealTimers());

    it("dates Bing's latest pull by its last good run, so links that run no longer returned are lost", async () => {
      h.backlinks = [
        {
          via: "bing",
          source_url: "https://faded.sg/a",
          target_url: "https://www.mpillow.com/en-sg",
          source_host: "faded.sg",
          first_seen: "2026-06-01",
          last_seen: "2026-11-20",
        },
      ];
      h.bingRun = { source: "bing", ran_at: "2026-12-03T23:30:00Z", ok_at: "2026-12-03T23:30:00Z", note: null };
      const report = await getReferringDomains({ range: "28d" });
      expect(report).toMatchObject({ latestBingPull: "2026-12-03", live: 0, lostInRange: 1 });
      expect(report.lostDomains.map((d) => d.domain)).toEqual(["faded.sg"]);

      h.bingRun = null;
      expect(await getReferringDomains({ range: "28d" })).toMatchObject({ latestBingPull: "2026-11-20", live: 1, lostInRange: 0 });
    });

    it("passes on the referral job's last problem, dated in Singapore, and nothing once a run succeeds", async () => {
      h.backlinks = [];
      h.bingRun = null;
      const refused = "refused to delete links from 2 of 3 sites: check isExcludedHost";
      h.referralRun = { source: "referrals", ran_at: "2026-12-04T22:00:00Z", ok_at: "2026-12-01T22:00:00Z", note: refused };
      expect((await getReferringDomains({ range: "28d" })).referralProblem).toEqual({ day: "2026-12-05", note: refused });

      h.referralRun = { source: "referrals", ran_at: "2026-12-05T22:00:00Z", ok_at: "2026-12-05T22:00:00Z", note: null };
      expect((await getReferringDomains({ range: "28d" })).referralProblem).toBeNull();
      h.referralRun = null;
    });
  });
});
