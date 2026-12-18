import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  templates: [] as Row[],
  writes: [] as string[],
}));

vi.mock("@/lib/auth/admin", () => ({ requireAdmin: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/spatial-fillings/dimension-overrides.server", () => ({ loadDimensionOverrides: async () => ({}) }));
vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => ({
    from: (table: string) => {
      const filters: Row = {};
      let written: Row | null = null;
      const write = (method: string) => (payload?: unknown) => {
        h.writes.push(`${table}.${method}`);
        written = (Array.isArray(payload) ? payload[0] : payload) as Row;
        return b;
      };
      const rows = (): Row[] => {
        if (table === "bom_template_keys") return h.templates.map((t) => ({ template_id: t.id, key: "M" }));
        if (table !== "bom_templates") return [];
        return h.templates.filter((t) => Object.entries(filters).every(([c, v]) => t[c] === v));
      };
      const b = {
        select: () => b,
        eq: (c: string, v: unknown) => ((filters[c] = v), b),
        in: () => b,
        is: () => b,
        order: () => b,
        update: write("update"),
        delete: write("delete"),
        insert: write("insert"),
        upsert: write("upsert"),
        maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
        single: async () => ({ data: { id: 99, ...(written ?? {}) }, error: null }),
        then: (resolve: (v: unknown) => unknown) => resolve({ data: rows(), error: null }),
      };
      return b;
    },
  }),
}));

const { POST } = await import("@/app/[lang]/settings/inventory/configure/templates/route");

const create = (body: Row) =>
  POST(
    new Request("https://x.test/en-sg/settings/inventory/configure/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "pillow", key: "M", keys: ["M"], role: "filling", lines: [], ...body }),
    }) as never,
  );

beforeEach(() => {
  h.writes = [];
  h.templates = [{ id: 7, kind: "pillow", role: "filling", name: "Firm", key: "M", is_active: false, notes: "keep me" }];
});

describe("creating a Filling Template with createOnly", () => {
  it("refuses a name a template at that size already has, and writes nothing", async () => {
    const res = await create({ name: "Firm", createOnly: true });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('"Firm" is already a template for Size M. Choose another name.');
    expect(h.writes).toEqual([]);
  });

  it("creates a new template when the name is free", async () => {
    const res = await create({ name: "Firm for Tan", createOnly: true });
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.updatedExisting).toBe(false);
    expect(json.template.id).toBe(99);
    expect(h.writes).toContain("bom_templates.insert");
    expect(h.writes).not.toContain("bom_template_lines.delete");
  });

  it("still updates the same-named template without the flag, as the Configure page relies on", async () => {
    const res = await create({ name: "Firm" });
    expect(res.status).toBe(200);
    expect((await res.json()).updatedExisting).toBe(true);
    expect(h.writes).toContain("bom_template_lines.delete");
  });
});
