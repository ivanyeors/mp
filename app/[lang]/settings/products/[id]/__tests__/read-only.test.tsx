// @vitest-environment jsdom
import { click, settle, until } from "@/components/block-editor/__tests__/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LoadedProduct } from "../product-editor-client";

vi.mock("next/navigation", () => ({
  useParams: () => ({ lang: "en-US", id: "p1" }),
  usePathname: () => "/en-sg/settings/products/p1",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: () => {} }),
}));
vi.mock("sonner", () => ({ toast: { message: vi.fn(), error: vi.fn(), success: vi.fn() } }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/components/ui/image-picker", () => ({ ImagePicker: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/components/markdown-editor/markdown-editor", () => ({
  MarkdownEditor: ({ id }: { id: string }) => <div id={id} contentEditable data-testid="markdown-editor" />,
}));

const { ProductEditorClient } = await import("../product-editor-client");

const variant = (id: string, title: string) => ({
  id,
  product_id: "p1",
  title,
  sku: `SKU-${id}`,
  option1: null,
  option2: null,
  option3: null,
  price: 49,
  compare_at_price: null,
  cost_price: null,
  currency: "SGD",
  stock_quantity: 5,
  track_inventory: true,
  is_active: true,
  position: 0,
  item_id: null,
  pillow_product_id: null,
  price_key: null,
});

const product = {
  id: "p1",
  slug: "travel-pouch",
  status: "active",
  product_type: "accessory",
  category_id: null,
  tags: ["travel"],
  featured: false,
  is_auto_generated: false,
  stripe_product_id: "prod_1",
  content: {
    "en-US": { title: "Travel Pouch", description: "A pouch.", body: "Fits a pillow.", seo_title: "", seo_description: "", seo_answer: "" },
  },
  product_variants: [variant("v1", "Small"), variant("v2", "Large")],
  product_images: [
    { id: "i1", product_id: "p1", url: "https://img.test/1.jpg", alt_text: null, position: 0 },
    { id: "i2", product_id: "p1", url: "https://img.test/2.jpg", alt_text: null, position: 1 },
  ],
} as unknown as LoadedProduct;

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<{ ok: boolean; json: () => Promise<unknown> }>>(async () => ({
  ok: true,
  json: async () => ({ ok: true, row: product }),
}));

let root: Root | null = null;
beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  await settle();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

async function mount(canEdit: boolean) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <ProductEditorClient
        initialData={{ product: { ok: true, row: product } }}
        categories={[]}
        stripeMode="test"
        ai={{ on: true, configured: true }}
        canEdit={canEdit}
        canUpload={canEdit}
      />,
    ),
  );
  await settle();
}

const buttonTexts = () => [...document.querySelectorAll("button")].map((b) => b.textContent?.trim() ?? "");
const writeButtons = () =>
  buttonTexts().filter((t) => /^(Save|Saving|Add image|Add variant|Update|Sync to Stripe|Write with Claude|Generate SEO|Promote)/.test(t));
const labelled = (label: string) => [...document.querySelectorAll(`[aria-label="${label}"]`)];
const enabledFields = (scope: ParentNode = document) =>
  [...scope.querySelectorAll<HTMLElement>("input, textarea, select, [role='switch'], [role='combobox'], [contenteditable='true']")]
    .filter((el) => !el.matches(":disabled") && el.getAttribute("aria-disabled") !== "true" && !(el as HTMLInputElement).readOnly)
    .map((el) => el.id || el.getAttribute("aria-label") || el.outerHTML.slice(0, 80));

describe("Product editor without products-edit", () => {
  it("shows the product with no Save, Sync, Add or Write with Claude, and no image or variant controls", async () => {
    await mount(false);
    expect(document.body.textContent).toContain("Travel Pouch");
    expect(writeButtons()).toEqual([]);
    expect(labelled("Remove image")).toEqual([]);
    expect(labelled("Move image later")).toEqual([]);
    expect(labelled("Delete Small")).toEqual([]);
    expect(labelled("Remove tag travel")).toEqual([]);
  });

  it("leaves every field disabled, the body shown as read-only text and the variant switches off", async () => {
    await mount(false);
    expect(document.querySelector("[data-testid='markdown-editor']")).toBeNull();
    expect(document.querySelector<HTMLTextAreaElement>("#body-en-US")?.value).toBe("Fits a pillow.");
    expect(document.querySelector<HTMLInputElement>("#title-en-US")?.matches(":disabled")).toBe(true);
    expect(document.querySelector<HTMLInputElement>("#slug-input")?.matches(":disabled")).toBe(true);
    expect(document.querySelector<HTMLButtonElement>("#status-select")?.matches(":disabled")).toBe(true);
    expect(enabledFields()).toEqual([]);
  });

  it("opens a variant to view with every field disabled and only Close", async () => {
    await mount(false);
    await click([...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === "View")!);
    const dialog = await until(() => document.querySelector<HTMLElement>('[role="dialog"]'));
    expect(dialog.querySelector("h2")?.textContent).toBe("Variant");
    expect(dialog.querySelector<HTMLInputElement>("#vf-title")?.value).toBe("Small");
    expect(enabledFields(dialog)).toEqual([]);
    expect(new Set([...dialog.querySelectorAll("button")].map((b) => b.textContent?.trim()).filter(Boolean))).toEqual(new Set(["Close"]));
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method)).toEqual([]);
  });
});

describe("Product editor with products-edit", () => {
  it("keeps Save, Add image, Add variant, Sync to Stripe and the AI buttons", async () => {
    await mount(true);
    expect(writeButtons()).toEqual(
      expect.arrayContaining(["Save", "Add image", "Add variant", "Sync to Stripe", "Write with Claude", "Generate SEO", "Save product"]),
    );
    expect(labelled("Remove image")).toHaveLength(2);
    expect(document.querySelector("[data-testid='markdown-editor']")).not.toBeNull();
    expect(document.querySelector<HTMLInputElement>("#title-en-US")?.matches(":disabled")).toBe(false);
  });
});
