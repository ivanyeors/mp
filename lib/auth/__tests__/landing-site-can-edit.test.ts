import { isValidElement, type ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Permission } from "@/lib/auth/permissions";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({ permissions: new Set<string>(), db: {} as FakeDb }));

vi.mock("@/lib/auth/admin", () => ({
  requireAdminPage: vi.fn(async () => ({
    memberId: "m1",
    isOwner: false,
    grantsAll: false,
    permissions: h.permissions,
  })),
  assertAdmin: vi.fn(async () => {
    throw new Error("not called by a page render");
  }),
}));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db) };
});
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
vi.mock("@/lib/faq", () => ({ getAllFaqCategoriesAdmin: async () => [], getAllFaqItemsAdmin: async () => [] }));
vi.mock("@/lib/ecommerce/admin/product-picker", () => ({ listProductPickerOptions: async () => [] }));
vi.mock("@/lib/discovery-source", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/discovery-source")>()),
  getDiscoverySourceCatalogOrThrow: async () => ({ options: [] }),
}));
vi.mock("@/lib/blogs", () => ({
  listAdminBlogPosts: async () => [],
  getAdminBlogPostById: async () => ({ row: { slug: "first", status: "draft", author: "Mpillow", image_url: null } }),
}));
vi.mock("@/lib/partners", () => ({ getPartnersPageRow: async () => null, listAdminLocationRows: async () => [] }));
vi.mock("@/lib/landing-sections", () => ({ listLandingSectionRows: async () => [] }));
vi.mock("@/lib/slide-in-pages/store", () => ({ listSlideInRows: async () => [] }));
vi.mock("@/lib/media-assets/admin/gallery", () => ({ loadMediaGallerySeed: async () => null }));

const { ReviewActions } = await import("@/app/[lang]/settings/partner-applications/review-actions");
const { PartnerTermsEditor } = await import("@/components/settings/partner-terms-editor");
const { MilestoneRungsEditor } = await import("@/components/partner/milestone-rungs-editor");
const { PartnerSelfPurchaseEditor } = await import("@/components/settings/partner-self-purchase-editor");
const { PartnerPayouts } = await import("@/app/[lang]/settings/partner-commissions/partner-payouts");

type Props = { params: Promise<Record<string, string>>; searchParams: Promise<Record<string, string>> };
type Page = (props: Props) => Promise<unknown>;
type Loader = () => Promise<{ default: unknown }>;

const PARTNER_ID = "00000000-0000-4000-8000-00000000b001";

async function render(load: Loader, permissions: Permission[], params: Record<string, string> = {}, query: Record<string, string> = {}) {
  h.permissions = new Set(permissions);
  const page = (await load()).default as Page;
  return page({ params: Promise.resolve({ lang: "en-sg", ...params }), searchParams: Promise.resolve(query) });
}

function find(node: unknown, type: unknown): ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(node)) return node.flatMap((n) => find(n, type));
  if (!isValidElement<Record<string, unknown>>(node)) return [];
  return [...(node.type === type ? [node] : []), ...find(node.props.children, type)];
}

const canEditOf = async (...args: Parameters<typeof render>) =>
  ((await render(...args)) as ReactElement<{ canEdit?: boolean }>).props.canEdit;

beforeEach(() => {
  h.permissions = new Set();
  h.db = {
    partner_users: [
      {
        id: "pu1",
        auth_user_id: null,
        email: "clinic@x.test",
        questionnaire: { companyName: "Clinic" },
        application_status: "pending",
        created_at: "2026-12-01T00:00:00Z",
      },
    ],
    partners: [{ id: PARTNER_ID, name: "Clinic", visible: true }],
  };
});

const PAGES: [string, Permission, Permission, Loader, Record<string, string>?, Record<string, string>?][] = [
  ["Page Builder", "page-builder", "page-builder-edit", () => import("@/app/[lang]/settings/page-builder/page")],
  [
    "Page Builder sub page",
    "page-builder",
    "page-builder-edit",
    () => import("@/app/[lang]/settings/page-builder/page"),
    {},
    { page: "size-matters" },
  ],
  ["Partners", "partners", "partners-edit", () => import("@/app/[lang]/settings/partners/page")],
  ["Blogs", "blogs", "blogs-edit", () => import("@/app/[lang]/settings/blogs/page")],
  ["Blog post", "blogs", "blogs-edit", () => import("@/app/[lang]/settings/blogs/[id]/page"), { id: PARTNER_ID }],
  ["FAQ", "faq", "faq-edit", () => import("@/app/[lang]/settings/faq/page")],
  ["Forms", "forms", "forms-edit", () => import("@/app/[lang]/settings/forms/page")],
  ["Media", "media", "media-edit", () => import("@/app/[lang]/settings/media/page")],
];

describe("each landing-site page hands its client canEdit from its Edit key", () => {
  for (const [name, view, edit, load, params, query] of PAGES) {
    it(`${name}: ${view} alone is read-only, ${edit} can edit`, async () => {
      expect(await canEditOf(load, [view], params, query)).toBe(false);
      expect(await canEditOf(load, [view, edit], params, query)).toBe(true);
    });
  }

  it("a new blog post needs blogs-edit: blogs alone goes back to the list", async () => {
    const load = () => import("@/app/[lang]/settings/blogs/[id]/page");
    await expect(render(load, ["blogs"], { id: "new" })).rejects.toThrow("REDIRECT /en-sg/settings/blogs");
    expect(await canEditOf(load, ["blogs", "blogs-edit"], { id: "new" })).toBe(true);
  });

  it("Partner applications: Approve and Reject show only with partner-applications-edit", async () => {
    const load = () => import("@/app/[lang]/settings/partner-applications/page");
    expect(find(await render(load, ["partner-applications"]), ReviewActions)).toHaveLength(0);
    expect(find(await render(load, ["partner-applications", "partner-applications-edit"]), ReviewActions)).toHaveLength(1);
  });

  it("Partner commissions: every editor and Payouts get canEdit from partner-commissions-edit", async () => {
    const load = () => import("@/app/[lang]/settings/partner-commissions/page");
    const editors = [PartnerTermsEditor, MilestoneRungsEditor, PartnerSelfPurchaseEditor, PartnerPayouts];
    const flags = async (permissions: Permission[]) => {
      const tree = await render(load, permissions);
      return editors.map((type) => find(tree, type).map((el) => el.props.canEdit));
    };
    expect(await flags(["partner-commissions"])).toEqual([[false], [false], [false], [false]]);
    expect(await flags(["partner-commissions", "partner-commissions-edit"])).toEqual([[true], [true], [true], [true]]);
  });

  it("Hide partner listing: partners alone is told it needs Partners: make changes, with no Hide button", async () => {
    const load = () => import("@/app/[lang]/settings/partners/hide/page");
    const viewOnly = (await render(load, ["partners"], {}, { partner: PARTNER_ID })) as ReactElement<{ title?: string }>;
    expect(viewOnly.props.title).toBe("You can't hide this listing");
    expect(find(viewOnly, "form")).toHaveLength(0);

    const editor = await render(load, ["partners", "partners-edit"], {}, { partner: PARTNER_ID });
    expect(find(editor, "form")).toHaveLength(1);
  });
});
