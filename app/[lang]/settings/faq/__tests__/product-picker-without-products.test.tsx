// @vitest-environment jsdom
import { click, settle, until } from "@/components/block-editor/__tests__/dom";
import { act, isValidElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({
  db: {} as Record<string, Record<string, unknown>[]>,
  identity: null as { id: string; email: string } | null,
}));

vi.mock("@/lib/auth/user", () => ({
  getAuthUser: () => Promise.resolve(h.identity),
  getAuthIdentity: () => Promise.resolve(h.identity),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
  usePathname: () => "/en-sg/settings/faq",
}));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db as FakeDb) };
});
vi.mock("@/lib/faq", () => ({
  getAllFaqCategoriesAdmin: vi.fn(async () => []),
  getAllFaqItemsAdmin: vi.fn(async () => []),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { default: FaqSettingsRoute } = await import("../page");
const productsRoute = await import("@/app/api/shop/products/route");

const BASIC_ID = "84c85b30-c6ee-40fc-9cbe-1a5e66dc6c99";
const FAQ_ONLY = { id: "r-faq", key: "faq-writer", name: "FAQ writer", is_system: false, grants_all: false, permissions: ["faq"] };

beforeEach(() => {
  h.identity = { id: "auth-1", email: "writer@mpillow.test" };
  h.db = {
    admin_roles: [FAQ_ONLY],
    admin_users: [{ id: "m-1", email: "writer@mpillow.test", role_id: "r-faq", is_active: true, auth_user_id: "auth-1" }],
    products: [
      {
        id: BASIC_ID,
        slug: "mpillow-basic",
        status: "active",
        product_type: "pillow",
        content: { "en-US": { title: "Mpillow Basic" } },
        created_at: "2026-12-01T00:00:00Z",
      },
      {
        id: "6f1d0c3a-2b4e-4c5d-8e9f-0a1b2c3d4e5f",
        slug: "travel-case",
        status: "active",
        product_type: "accessory",
        content: { "en-US": { title: "Travel case" } },
        created_at: "2026-12-02T00:00:00Z",
      },
      {
        id: "7a2e1d4b-3c5f-4d6e-9f0a-1b2c3d4e5f60",
        slug: "old-cover",
        status: "archived",
        product_type: "accessory",
        content: { "en-US": { title: "Old cover" } },
        created_at: "2026-12-03T00:00:00Z",
      },
    ],
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith("/api/shop/products")) return productsRoute.GET(new Request(`http://x${url}`, init));
      if (url.startsWith("/api/page-faq/sets?surface_key=")) {
        const key = decodeURIComponent(url.split("=")[1]);
        return Response.json({ set: { id: `set-${key}`, surface_key: key, titles: {}, visible: true, items: [] } });
      }
      return Response.json({ ok: true });
    }),
  );
});

let root: Root | null = null;
afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  await settle();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const params = Promise.resolve({ lang: "en-US" });
const fetched = () => vi.mocked(fetch).mock.calls.map(([u]) => String(u));
const productOptions = () =>
  [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].map((el) => el.textContent?.trim());

async function openPageFaqsTab() {
  const tab = [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.textContent === "Page FAQs")!;
  await act(async () => {
    tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
  });
  await settle();
}

describe("Page FAQs product picker for a role with FAQ and not Products", () => {
  it("the products API refuses this role", async () => {
    const res = await productsRoute.GET(new Request("http://x/api/shop/products?status=active"));
    expect(res.status).toBe(403);
  });

  it("lists the active products the FAQ page read on the server, and fetches none", async () => {
    const page = await FaqSettingsRoute({ params });
    expect(isValidElement(page)).toBe(true);

    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(page as ReactElement));
    await settle();
    await openPageFaqsTab();

    const picker = await until(() => document.querySelector<HTMLElement>("[data-page-faq-product-picker]"));
    expect(picker.hasAttribute("disabled")).toBe(false);
    await act(async () => {
      picker.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await settle();

    expect(productOptions()).toEqual(["Travel case (travel-case)", "Mpillow Basic (mpillow-basic)"]);
    expect(fetched().filter((u) => u.startsWith("/api/shop/products"))).toEqual([]);

    const basic = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((el) =>
      el.textContent?.includes("mpillow-basic"),
    )!;
    await click(basic);
    await settle();
    expect(document.querySelector("code")?.textContent).toBe(`product:${BASIC_ID}`);
    expect(document.querySelector("[data-page-faq-preview]")?.getAttribute("href")).toContain("/shop/mpillow-basic");
  });
});
