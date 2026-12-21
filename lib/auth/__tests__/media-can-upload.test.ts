import { isValidElement, type ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Permission } from "@/lib/auth/permissions";

const h = vi.hoisted(() => ({ permissions: new Set<string>() }));

const ctx = () => ({ memberId: "m1", email: "m@x.test", isOwner: false, grantsAll: false, permissions: h.permissions });
vi.mock("@/lib/auth/admin", () => ({
  requireAdminPage: vi.fn(async () => ctx()),
  getAdminContext: vi.fn(async () => ctx()),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error("NOT FOUND");
  },
}));
vi.mock("@/lib/blogs", () => ({
  getAdminBlogPostById: async () => ({ row: { slug: "first", status: "draft", author: "Mpillow", image_url: null } }),
}));
vi.mock("@/lib/partners", () => ({ getPartnersPageRow: async () => null, listAdminLocationRows: async () => [] }));
vi.mock("@/lib/landing-sections", () => ({ listLandingSectionRows: async () => [] }));
vi.mock("@/lib/slide-in-pages/store", () => ({ listSlideInRows: async () => [] }));
vi.mock("@/lib/ecommerce/admin/products", () => ({
  listAdminProducts: async () => ({ ok: false }),
  getAdminProduct: async () => ({ ok: false }),
}));
vi.mock("@/lib/ecommerce/categories", () => ({ getCategoryTree: async () => [] }));
vi.mock("@/lib/ai/page-availability", () => ({ readAiWritingAvailability: async () => ({ available: false }) }));
vi.mock("@/lib/stripe/mode", () => ({ stripeMode: () => "test" }));
vi.mock("@/app/[lang]/settings/inventory/configure/configure-client", () => ({ ConfigureClient: () => null }));

const { MediaUploadProvider } = await import("@/components/ui/media-upload");

type Loader = () => Promise<{ default: unknown }>;
type Page = (props: { params: Promise<Record<string, string>>; searchParams: Promise<Record<string, string>> }) => Promise<unknown>;

async function render(load: Loader, permissions: Permission[], params: Record<string, string> = {}, query: Record<string, string> = {}) {
  h.permissions = new Set(permissions);
  const page = (await load()).default as Page;
  return page({ params: Promise.resolve({ lang: "en-sg", ...params }), searchParams: Promise.resolve(query) });
}

const canUploadOf = async (...args: Parameters<typeof render>) =>
  ((await render(...args)) as ReactElement<{ canUpload?: boolean }>).props.canUpload;

const ID = "00000000-0000-4000-8000-00000000c001";

const PAGES: [string, Permission[], Loader, Record<string, string>?, Record<string, string>?][] = [
  ["Page Builder", ["page-builder", "page-builder-edit"], () => import("@/app/[lang]/settings/page-builder/page")],
  ["Page Builder sub page", ["page-builder", "page-builder-edit"], () => import("@/app/[lang]/settings/page-builder/page"), {}, { page: "size-matters" }],
  ["Partners", ["partners", "partners-edit"], () => import("@/app/[lang]/settings/partners/page")],
  ["Blog post", ["blogs", "blogs-edit"], () => import("@/app/[lang]/settings/blogs/[id]/page"), { id: ID }],
  ["New blog post", ["blogs", "blogs-edit"], () => import("@/app/[lang]/settings/blogs/[id]/page"), { id: "new" }],
  ["Products (Categories tab)", ["products", "categories"], () => import("@/app/[lang]/settings/products/page")],
  ["Product", ["products", "products-edit"], () => import("@/app/[lang]/settings/products/[id]/page"), { id: ID }],
  ["Configure", ["configure", "configure-edit"], () => import("@/app/[lang]/settings/inventory/configure/page")],
];

beforeEach(() => {
  h.permissions = new Set();
});

describe("each page that mounts the image picker hands it canUpload from media-edit", () => {
  for (const [name, keys, load, params, query] of PAGES) {
    it(`${name}: with media only, no Upload; with media-edit, Upload`, async () => {
      expect(await canUploadOf(load, [...keys, "media"], params, query)).toBe(false);
      expect(await canUploadOf(load, [...keys, "media", "media-edit"], params, query)).toBe(true);
    });
  }

  it("Inventory: its layout hands the picker canUpload from media-edit, since its page is a client file", async () => {
    const { default: InventoryLayout } = await import("@/app/[lang]/settings/inventory/layout");
    for (const [permissions, canUpload] of [
      [["inventory", "media"], false],
      [["inventory", "media", "media-edit"], true],
    ] as const) {
      h.permissions = new Set(permissions);
      const tree = await InventoryLayout({ children: "page" });
      expect(isValidElement(tree) && tree.type).toBe(MediaUploadProvider);
      expect((tree as ReactElement<{ canUpload: boolean }>).props.canUpload).toBe(canUpload);
    }
  });
});
