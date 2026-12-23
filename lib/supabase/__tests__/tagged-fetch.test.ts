// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const revalidateTag = vi.fn();
vi.hoisted(async () => {
  (globalThis as { AsyncLocalStorage?: unknown }).AsyncLocalStorage = (await import("node:async_hooks")).AsyncLocalStorage;
});
vi.mock("next/cache", () => ({ revalidateTag }));

import { workUnitAsyncStorage, type PrerenderStoreLegacy, type RequestStore } from "next/dist/server/app-render/work-unit-async-storage.external";
import { DRAFT_ONLY, restCall, saveBriefly, taggedFetch } from "../tagged-fetch";

const REST = "https://db.example/rest/v1";
const answer = vi.fn<typeof fetch>();
const tagsOf = () => (answer.mock.calls[0]![1] as { next?: { tags?: string[] } }).next?.tags;

const savedPage = () => ({ type: "prerender-legacy", revalidate: 60, expire: 86_400 }) as PrerenderStoreLegacy;

beforeEach(() => {
  vi.stubGlobal("fetch", answer);
  answer.mockResolvedValue(new Response("[]"));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("a read", () => {
  it("tags the page with its table and every table embedded in it", async () => {
    await taggedFetch(`${REST}/products?select=${encodeURIComponent("id,product_variants(id,price),images:product_images!product_images_product_id_fkey(url)")}`);
    expect(tagsOf()).toEqual(["db:products", "db:product_variants", "db:product_images"]);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("tags a view with the tables behind it, which are what gets written", async () => {
    await taggedFetch(`${REST}/variant_stock?select=*`);
    expect(tagsOf()).toContain("db:inventory_transactions");
    expect(tagsOf()).not.toContain("db:variant_stock");
  });

  it("is a read when a function only reads, though it is a POST", async () => {
    await taggedFetch(`${REST}/rpc/welcome_bonus_standing`, { method: "POST" });
    expect(tagsOf()).toEqual(["db:site_settings"]);
  });

  it.each([500, 503, 401, 429])("answered %i lets the page be saved for a second at most", async (status) => {
    answer.mockResolvedValue(new Response("", { status }));
    const page = savedPage();
    await workUnitAsyncStorage.run(page, () => taggedFetch(`${REST}/products?select=id`));
    expect([page.revalidate, page.expire]).toEqual([1, 1]);
  });

  it("that never answered does the same, and still fails", async () => {
    answer.mockRejectedValue(new TypeError("fetch failed"));
    const page = savedPage();
    await expect(workUnitAsyncStorage.run(page, () => taggedFetch(`${REST}/products?select=id`))).rejects.toThrow("fetch failed");
    expect([page.revalidate, page.expire]).toEqual([1, 1]);
  });

  it("that failed never lengthens what a page set for itself: 0 stays 0", async () => {
    answer.mockResolvedValue(new Response("", { status: 500 }));
    const page = { ...savedPage(), revalidate: 0, expire: 0 };
    await workUnitAsyncStorage.run(page, () => taggedFetch(`${REST}/products?select=id`));
    expect([page.revalidate, page.expire]).toEqual([0, 0]);
  });

  it.each([200, 404, 406])("answered %i leaves the page to be saved for its own time", async (status) => {
    answer.mockResolvedValue(new Response("", { status }));
    const page = savedPage();
    await workUnitAsyncStorage.run(page, () => taggedFetch(`${REST}/products?select=id`));
    expect([page.revalidate, page.expire]).toEqual([60, 86_400]);
  });
});

describe("a write", () => {
  it.each(["POST", "PATCH", "DELETE"])("by %s to a public table drops the pages that read it, at once", async (method) => {
    await taggedFetch(`${REST}/products?id=eq.1`, { method });
    expect(revalidateTag.mock.calls).toEqual([["db:products", { expire: 0 }]]);
    expect(tagsOf()).toBeUndefined();
  });

  it("by a database function drops the pages of every table it writes", async () => {
    await taggedFetch(`${REST}/rpc/deduct_order_stock`, { method: "POST" });
    expect(revalidateTag.mock.calls.map(([tag]) => tag)).toEqual(["db:inventory_transactions", "db:orders", "db:product_variants"]);
  });

  it("that failed drops nothing", async () => {
    answer.mockResolvedValue(new Response("", { status: 409 }));
    await taggedFetch(`${REST}/products?id=eq.1`, { method: "PATCH" });
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("to a table no public page reads drops nothing", async () => {
    await taggedFetch(`${REST}/support_chat_messages`, { method: "POST" });
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it.each([
    ["landing_sections", { draft_content: {}, draft_visible: false, updated_at: "now" }],
    ["landing_sections", { draft_deleted: true, updated_at: "now" }],
    ["slide_in_sections", { draft_content: null, updated_at: "now" }],
  ])("of a draft to %s drops nothing: no visitor's page shows it", async (table, body) => {
    await taggedFetch(`${REST}/${table}?id=eq.1`, { method: "PATCH", body: JSON.stringify(body) });
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it.each([
    ["landing_sections", "PATCH", { slug: "new-name", updated_at: "now" }],
    ["landing_sections", "POST", { section_type: "hero", draft_visible: true }],
    ["slide_in_sections", "PATCH", { content: {}, draft_content: null }],
    ["blog_posts", "PATCH", { updated_at: "now" }],
  ])("of anything a page shows to %s still drops, by %s", async (table, method, body) => {
    await taggedFetch(`${REST}/${table}?id=eq.1`, { method, body: JSON.stringify(body) });
    expect(revalidateTag).toHaveBeenCalledWith(`db:${table}`, { expire: 0 });
  });

  it("its writer marked as a draft drops nothing", async () => {
    await taggedFetch(`${REST}/blog_posts?id=eq.1`, { method: "PATCH", body: "{}", headers: new Headers({ [DRAFT_ONLY]: "1" }) });
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it.each(["publish_landing_draft", "discard_landing_draft", "restore_landing_snapshot", "publish_slide_in_draft", "discard_slide_in_draft", "restore_slide_in_snapshot"])(
    "by %s still drops",
    async (fn) => {
      await taggedFetch(`${REST}/rpc/${fn}`, { method: "POST", body: "{}" });
      expect(revalidateTag).toHaveBeenCalledOnce();
    },
  );

  it("still answers when nothing can be dropped, as in a script", async () => {
    revalidateTag.mockImplementationOnce(() => {
      throw new Error("Invariant: static generation store missing");
    });
    expect((await taggedFetch(`${REST}/products?id=eq.1`, { method: "PATCH" })).status).toBe(200);
  });
});

it("leaves sign-in, storage and other hosts alone", async () => {
  for (const url of ["https://db.example/auth/v1/user", "https://db.example/storage/v1/object/a.png"]) {
    expect(restCall(url)).toBeNull();
    await taggedFetch(url, { method: "POST" });
  }
  expect(answer.mock.calls.every(([, init]) => !(init as { next?: unknown }).next)).toBe(true);
});

it("changes nothing for a page made per request, or outside a page, as in a script", async () => {
  const request = { type: "request" } as RequestStore;
  await workUnitAsyncStorage.run(request, saveBriefly);
  expect(request).toEqual({ type: "request" });
  await expect(saveBriefly()).resolves.toBeUndefined();
});
