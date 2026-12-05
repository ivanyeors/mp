import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  active: [] as { domain: string; label: string | null }[],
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
    from: () => ({
      select: () => ({ eq: () => ({ order: async () => ({ data: h.active, error: null }) }) }),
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

const { addCompetitor, removeCompetitor } = await import("../links-actions");

describe("links actions", () => {
  beforeEach(() => {
    h.active = [];
    h.upserts = [];
    h.deletes = [];
    h.admins = 0;
  });

  it("checks the Analytics permission first in every action", () => {
    const source = readFileSync(new URL("../links-actions.ts", import.meta.url), "utf8");
    const actions = [...source.matchAll(/export async function (\w+).*\{\n\s*(.*)/g)];
    expect(actions.map((m) => m[1])).toEqual(["getAuthority", "addCompetitor", "removeCompetitor", "getReferringDomains"]);
    for (const [, name, first] of actions) expect({ name, first }).toEqual({ name, first: 'await assertAdmin("analytics");' });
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
});
