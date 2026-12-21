import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  calls: [] as [string, ...unknown[]][],
  result: { data: [] as unknown[] | null, error: null as { message: string } | null },
}));

vi.mock("@/lib/supabase/server", () => ({
  supabaseAdmin: () => {
    const q: Record<string, unknown> = {
      then: (resolve: (v: unknown) => unknown) => resolve(h.result),
    };
    for (const step of ["from", "select", "eq", "not", "order", "range"]) {
      q[step] = (...args: unknown[]) => (h.calls.push([step, ...args]), q);
    }
    return q;
  },
}));

const { listProductPickerOptions, productPickerOption } = await import("../product-picker");

beforeEach(() => {
  h.calls = [];
  h.result = { data: [], error: null };
});

describe("product picker read", () => {
  it("selects only what a picker shows: no prices, stock, variants or images", async () => {
    await listProductPickerOptions({ includeCustomised: true });
    expect(h.calls).toContainEqual(["from", "products"]);
    expect(h.calls).toContainEqual(["select", "id, slug, status, content"]);
  });

  it("Page FAQs: active products, Customised ones included, newest 100", async () => {
    await listProductPickerOptions({ onlyStatus: "active", includeCustomised: true });
    expect(h.calls.slice(1)).toEqual([
      ["select", "id, slug, status, content"],
      ["eq", "status", "active"],
      ["order", "created_at", { ascending: false }],
      ["range", 0, 99],
    ]);
  });

  it("Discounts: every status, Customised products left out, newest 100", async () => {
    await listProductPickerOptions({ includeCustomised: false });
    expect(h.calls.slice(1)).toEqual([
      ["select", "id, slug, status, content"],
      ["not", "product_type", "in", "(pillow,bolster)"],
      ["order", "created_at", { ascending: false }],
      ["range", 0, 99],
    ]);
  });

  it("is null when the read fails, so the picker can say so", async () => {
    h.result = { data: null, error: { message: "timeout" } };
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await listProductPickerOptions({ includeCustomised: false })).toBeNull();
  });

  it("maps rows to id, slug, title and status only", async () => {
    h.result = {
      data: [{ id: "p1", slug: "travel-case", status: "active", content: { "en-US": { title: "Travel case" } }, price: 40 }],
      error: null,
    };
    expect(await listProductPickerOptions({ includeCustomised: false })).toEqual([
      { id: "p1", slug: "travel-case", title: "Travel case", status: "active" },
    ]);
  });
});

describe("product picker title", () => {
  const row = (content: Record<string, { title?: string }> | null) => ({ id: "p", slug: "the-slug", status: "draft", content });

  it("prefers en-US, then en, then any locale, then the slug", () => {
    expect(productPickerOption(row({ "zh-CN": { title: "枕头" }, en: { title: "Pillow" }, "en-US": { title: "Pillow US" } })).title).toBe("Pillow US");
    expect(productPickerOption(row({ "zh-CN": { title: "枕头" }, en: { title: "Pillow" } })).title).toBe("Pillow");
    expect(productPickerOption(row({ "zh-CN": { title: "枕头" } })).title).toBe("枕头");
    expect(productPickerOption(row({ "en-US": { title: "" } })).title).toBe("the-slug");
    expect(productPickerOption(row(null)).title).toBe("the-slug");
  });
});
