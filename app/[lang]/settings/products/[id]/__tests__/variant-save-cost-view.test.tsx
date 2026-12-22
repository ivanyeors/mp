// @vitest-environment jsdom
import { click, typeField, until } from "@/components/block-editor/__tests__/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import type { LoadedProduct } from "../product-editor-client";

const h = vi.hoisted(() => ({
  db: {} as Record<string, Record<string, unknown>[]>,
  identity: null as { id: string; email: string } | null,
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ lang: "en-US", id: "p1" }),
  usePathname: () => "/en-sg/settings/products/p1",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: () => {} }),
}));
vi.mock("sonner", () => ({ toast: { message: vi.fn(), error: vi.fn(), success: vi.fn() } }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/components/ui/image-picker", () => ({ ImagePicker: () => null }));
vi.mock("@/components/markdown-editor/markdown-editor", () => ({ MarkdownEditor: () => null }));
vi.mock("../seo-card", () => ({ SeoCard: () => null }));
vi.mock("@/lib/auth/user", () => ({
  getAuthUser: () => Promise.resolve(h.identity),
  getAuthIdentity: () => Promise.resolve(h.identity),
}));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db as FakeDb) };
});
vi.mock("@/lib/stripe/sync", () => ({ syncProductToStripeSafe: vi.fn(async () => undefined) }));

const { ProductEditorClient } = await import("../product-editor-client");
const { PATCH } = await import("@/app/api/shop/products/[id]/variants/[variantId]/route");

const VARIANT = {
  id: "v1",
  product_id: "p1",
  title: "Medium",
  sku: "TP-M",
  option1: null,
  option2: null,
  option3: null,
  price: 39,
  compare_at_price: null,
  cost_price: 12.5,
  currency: "SGD",
  stock_quantity: 4,
  track_inventory: true,
  is_active: true,
  position: 0,
};

const product = {
  id: "p1",
  slug: "travel-pouch",
  status: "draft",
  product_type: "accessory",
  category_id: null,
  tags: [],
  featured: false,
  is_auto_generated: false,
  content: { "en-US": { title: "Travel Pouch", description: "", body: "", seo_title: "", seo_description: "" } },
  product_variants: [VARIANT],
  product_images: [],
} as unknown as LoadedProduct;

const patches: { body: Record<string, unknown>; status: number }[] = [];

const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  if (url === "/api/shop/products/p1/variants/v1" && init?.method === "PATCH") {
    const res = await PATCH(new Request(`http://localhost${url}`, init), {
      params: Promise.resolve({ id: "p1", variantId: "v1" }),
    });
    patches.push({ body: JSON.parse(String(init.body)), status: res.status });
    return res;
  }
  return { ok: true, json: async () => ({ ok: true, row: product }) };
});

const ROLES = {
  merch: ["products", "products-edit", "media", "costings"],
  costs: ["products", "products-edit", "media", "costings", "costings-edit"],
};

let root: Root | null = null;
let host: HTMLElement;
beforeEach(() => {
  delete process.env.ADMIN_BOOTSTRAP_EMAILS;
  patches.length = 0;
  fetchMock.mockClear();
  vi.mocked(toast.error).mockClear();
  vi.stubGlobal("fetch", fetchMock);
  h.db = {
    admin_roles: Object.entries(ROLES).map(([key, permissions]) => ({
      id: `r-${key}`,
      key,
      name: key,
      is_system: false,
      grants_all: false,
      permissions,
    })),
    admin_users: Object.keys(ROLES).map((key) => ({
      id: key,
      email: `${key}@x.test`,
      role_id: `r-${key}`,
      is_active: true,
      auth_user_id: `auth-${key}`,
    })),
    products: [{ id: "p1", is_auto_generated: false }],
    product_variants: [{ ...VARIANT }],
  };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host.remove();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const editDialog = () =>
  [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].find((d) => d.querySelector("h2")?.textContent === "Edit variant") ??
  null;

async function editVariant(role: keyof typeof ROLES, change: { price?: string; cost?: string }) {
  h.identity = { id: `auth-${role}`, email: `${role}@x.test` };
  const perms = ROLES[role];
  await act(async () =>
    root!.render(
      <ProductEditorClient
        initialData={{ product: { ok: true, row: product } }}
        categories={[]}
        stripeMode="test"
        canSeeCost={perms.includes("costings")}
        canSetCost={perms.includes("costings-edit")}
        canEdit
        canUpload
      />,
    ),
  );
  const edit = [...document.querySelectorAll<HTMLButtonElement>("tr button")].find((b) => b.textContent?.trim() === "Edit")!;
  await click(edit);
  const dialog = await until(editDialog);
  const cost = dialog.querySelector<HTMLInputElement>("#vf-cost")!;
  const costShown = { value: cost.value, readOnly: cost.readOnly };
  if (change.price) typeField(dialog.querySelector<HTMLInputElement>("#vf-price")!, change.price);
  if (change.cost) typeField(cost, change.cost);
  await click([...dialog.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Update")!);
  await until(() => patches[0]);
  await until(() => (editDialog() === null || vi.mocked(toast.error).mock.calls.length > 0 ? true : null));
  return { costShown, patch: patches[0]!, saved: h.db.product_variants![0]! };
}

describe("a role with Products Edit and Costings View edits a variant that has a stored cost", () => {
  it("saves the new price and leaves the cost as it was", async () => {
    const { costShown, patch, saved } = await editVariant("merch", { price: "45" });
    expect(patch.status).toBe(200);
    expect(saved).toMatchObject({ price: 45, cost_price: 12.5 });
    expect(toast.error).not.toHaveBeenCalled();
    expect(patch.body).not.toHaveProperty("cost_price");
    expect(costShown).toEqual({ value: "12.5", readOnly: true });
  });
});

describe("a role with Costings Edit", () => {
  it("can still change the cost from the product editor", async () => {
    const { costShown, patch, saved } = await editVariant("costs", { cost: "14" });
    expect(costShown).toEqual({ value: "12.5", readOnly: false });
    expect(patch.status).toBe(200);
    expect(patch.body).toHaveProperty("cost_price", 14);
    expect(saved).toMatchObject({ price: 39, cost_price: 14 });
  });
});
