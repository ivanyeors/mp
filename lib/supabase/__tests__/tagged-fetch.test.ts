// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const revalidateTag = vi.fn();
const connection = vi.fn(async () => {});
vi.mock("next/cache", () => ({ revalidateTag }));
vi.mock("next/server", () => ({ connection }));

import { keepOutOfPageCache, renderPerRequest, restCall, taggedFetch } from "../tagged-fetch";

const REST = "https://db.example/rest/v1";
const answer = vi.fn<typeof fetch>();
const tagsOf = () => (answer.mock.calls[0]![1] as { next?: { tags?: string[] } }).next?.tags;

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

  it.each([500, 503, 401, 429])("answered %i keeps the page out of the cache", async (status) => {
    answer.mockResolvedValue(new Response("", { status }));
    await taggedFetch(`${REST}/products?select=id`);
    expect(connection).toHaveBeenCalledOnce();
  });

  it("that never answered keeps the page out of the cache and still fails", async () => {
    answer.mockRejectedValue(new TypeError("fetch failed"));
    await expect(taggedFetch(`${REST}/products?select=id`)).rejects.toThrow("fetch failed");
    expect(connection).toHaveBeenCalledOnce();
  });

  it.each([200, 404, 406])("answered %i leaves the page to be saved", async (status) => {
    answer.mockResolvedValue(new Response("", { status }));
    await taggedFetch(`${REST}/products?select=id`);
    expect(connection).not.toHaveBeenCalled();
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

it("lets a caller that has nothing to show hand the page over to be rendered per request", async () => {
  connection.mockRejectedValue(Object.assign(new Error("Dynamic server usage"), { digest: "DYNAMIC_SERVER_USAGE" }));
  await expect(renderPerRequest()).rejects.toThrow("Dynamic server usage");
  await expect(keepOutOfPageCache()).resolves.toBeUndefined();
});

it("leaves the caller's own error to show where there is no page, as in a script", async () => {
  connection.mockRejectedValue(new Error("`connection` was called outside a request scope"));
  await expect(renderPerRequest()).resolves.toBeUndefined();
});
