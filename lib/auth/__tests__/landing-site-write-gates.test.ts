import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { applyRequires, type Permission } from "@/lib/auth/permissions";

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  identity: null as { id: string; email: string } | null,
}));

vi.mock("@/lib/auth/user", () => ({
  getAuthUser: () => Promise.resolve(h.identity),
  getAuthIdentity: () => Promise.resolve(h.identity),
}));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db) };
});
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  updateTag: vi.fn(),
  unstable_cache: <T,>(fn: T) => fn,
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
vi.mock("@/lib/media-assets/drive", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/media-assets/drive")>()),
  listSharedDrives: () => Promise.resolve([{ id: "drive-1", name: "Shared" }]),
  listFolder: () => Promise.resolve({ items: [], nextPageToken: null }),
  searchFiles: () => Promise.resolve({ items: [{ id: "file-1", name: "report.pdf" }], nextPageToken: null }),
  resolveUrl: () => Promise.resolve({ id: "file-1", name: "photo.jpg" }),
}));

const landingSections = await import("@/app/api/landing-sections/route");
const landingPublish = await import("@/app/api/landing-sections/publish/route");
const slideInSection = await import("@/app/api/slide-in-sections/[page]/[slug]/route");
const slideInPublish = await import("@/app/api/slide-in-sections/[page]/publish/route");
const tiktok = await import("@/app/api/tiktok/resolve/route");
const partnersApi = await import("@/app/api/partners/route");
const partnersPage = await import("@/app/api/partners-page/route");
const applications = await import("@/app/[lang]/settings/partner-applications/actions");
const terms = await import("@/app/[lang]/settings/partner-commissions/actions");
const payouts = await import("@/app/[lang]/settings/partner-commissions/payout-actions");
const selfPurchase = await import("@/app/[lang]/settings/partner-commissions/self-purchase-actions");
const rungs = await import("@/components/partner/milestone-rungs-actions");
const blogsApi = await import("@/app/api/blogs/route");
const blogActions = await import("@/app/[lang]/settings/blogs/actions");
const faqCategories = await import("@/app/api/faq/categories/route");
const pageFaqItems = await import("@/app/api/page-faq/items/route");
const discoverySource = await import("@/app/api/settings/forms/discovery-source/route");
const mediaApi = await import("@/app/api/media/route");
const mediaAssets = await import("@/app/api/media-assets/route");
const mediaFolders = await import("@/app/api/media-folders/route");
const siteSettings = await import("@/app/api/site-settings/route");
const driveBrowse = await import("@/app/api/media/drive/browse/route");
const driveResolve = await import("@/app/api/media/drive/resolve/route");

const ID = "00000000-0000-4000-8000-00000000a001";
const json = (url: string, method: string, body: unknown) =>
  new Request(`http://x${url}`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
};

type Outcome = "refused" | "served";
const REFUSAL = "You don't have permission to change this";
async function answered(res: Response): Promise<Outcome> {
  expect(res.status, "signed in, so never 401").not.toBe(401);
  if (res.status !== 403) return "served";
  expect(await res.clone().json(), "a refusal says why").toEqual({ error: REFUSAL });
  return "refused";
}
async function outcome(attempt: () => Promise<unknown>): Promise<Outcome> {
  try {
    const res = await attempt();
    return res instanceof Response ? answered(res) : "served";
  } catch (err) {
    if (err instanceof Response) return answered(err);
    if (err instanceof Error && err.message === "Unauthorized") throw err;
    return err instanceof Error && err.message === REFUSAL ? "refused" : "served";
  }
}

const WRITES: Record<string, { view: Permission; edit: Permission; attempts: (() => Promise<unknown>)[] }> = {
  "Page Builder": {
    view: "page-builder",
    edit: "page-builder-edit",
    attempts: [
      () => landingSections.POST(json("/api/landing-sections", "POST", { section_type: "nope", slug: "x" })),
      () => landingPublish.POST(),
      () => landingPublish.DELETE(),
      () =>
        slideInSection.PATCH(json("/api/slide-in-sections/size-matters/header", "PATCH", { visible: true }), {
          params: Promise.resolve({ page: "nope", slug: "nope" }),
        }),
      () => slideInPublish.POST(new Request("http://x", { method: "POST" }), { params: Promise.resolve({ page: "nope" }) }),
      () => slideInPublish.DELETE(new Request("http://x", { method: "DELETE" }), { params: Promise.resolve({ page: "nope" }) }),
      () => tiktok.POST(json("/api/tiktok/resolve", "POST", {})),
    ],
  },
  Partners: {
    view: "partners",
    edit: "partners-edit",
    attempts: [
      () => partnersApi.POST(json("/api/partners", "POST", {})),
      () => partnersPage.PATCH(json("/api/partners-page", "PATCH", "not an object")),
    ],
  },
  "Partner applications": {
    view: "partner-applications",
    edit: "partner-applications-edit",
    attempts: [() => applications.rejectApplication(ID)],
  },
  "Partner commissions": {
    view: "partner-commissions",
    edit: "partner-commissions-edit",
    attempts: [
      () => payouts.recordPayoutAction(form({ partner_id: "not-a-uuid", amount: "x" })),
      () => terms.updatePartnerTerms(form({ partner_id: "not-a-uuid" })),
      () => selfPurchase.upsertSelfPurchaseRate(form({ partner_id: "not-a-uuid" })),
      () => rungs.upsertMilestoneRung(form({ tier: "x" })),
    ],
  },
  Blogs: {
    view: "blogs",
    edit: "blogs-edit",
    attempts: [
      () => blogsApi.POST(json("/api/blogs", "POST", {})),
      () => blogActions.deleteBlog(ID),
      () => blogActions.updateBlogStatus(ID, "draft"),
    ],
  },
  FAQ: {
    view: "faq",
    edit: "faq-edit",
    attempts: [
      () => faqCategories.POST(json("/api/faq/categories", "POST", {})),
      () => pageFaqItems.POST(json("/api/page-faq/items", "POST", {})),
    ],
  },
  Forms: {
    view: "forms",
    edit: "forms-edit",
    attempts: [() => discoverySource.PUT(json("/api/settings/forms/discovery-source", "PUT", {}))],
  },
  Media: {
    view: "media",
    edit: "media-edit",
    attempts: [
      () => mediaApi.POST(new Request("http://x/api/media", { method: "POST", body: new FormData() })),
      () => mediaAssets.POST(json("/api/media-assets", "POST", { action: "nope" })),
      () => mediaFolders.POST(json("/api/media-folders", "POST", { name: "" })),
      () => siteSettings.PUT(json("/api/site-settings", "PUT", {})),
      () => siteSettings.DELETE(new Request("http://x/api/site-settings?key=landing_hero", { method: "DELETE" })),
      () => driveBrowse.GET(new Request("http://x/api/media/drive/browse?q=report")),
      () => driveBrowse.GET(new Request("http://x/api/media/drive/browse")),
      () => driveResolve.GET(new Request("http://x/api/media/drive/resolve?url=https://drive.google.com/file/d/file-1/view")),
    ],
  },
};

const role = (id: string, permissions: string[]) => ({
  id,
  key: id,
  name: id,
  is_system: false,
  grants_all: false,
  permissions,
});
const member = (id: string, roleId: string) => ({
  id,
  email: `${id}@x.test`,
  role_id: roleId,
  is_active: true,
  auth_user_id: `auth-${id}`,
});
const signInWith = (permissions: string[]) => {
  h.db = {
    admin_roles: [role("r", permissions)],
    admin_users: [member("m", "r")],
    partners: [],
    partner_users: [],
    landing_sections: [],
    blog_posts: [],
    faq_categories: [],
    page_faq_items: [],
    media_assets: [],
    media_folders: [],
    site_settings: [],
  };
  h.identity = { id: "auth-m", email: "m@x.test" };
};

beforeEach(() => {
  delete process.env.ADMIN_BOOTSTRAP_EMAILS;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("landing-site writes check the page's Edit key", () => {
  for (const [page, { view, edit, attempts }] of Object.entries(WRITES)) {
    it(`${page}: ${view} alone is refused every write, and nothing is written`, async () => {
      signInWith([view, "media"]);
      const before = JSON.stringify(h.db);
      for (const attempt of attempts) expect(await outcome(attempt)).toBe("refused");
      expect(JSON.stringify(h.db)).toBe(before);
    });

    it(`${page}: ${edit} is served`, async () => {
      signInWith([view, edit, "media", "media-edit"]);
      for (const attempt of attempts) expect(await outcome(attempt)).toBe("served");
    });
  }
});

describe("Media View lists the library but cannot upload", () => {
  it("media alone reads the library and the folders", async () => {
    signInWith(["media"]);
    expect((await mediaAssets.GET(new Request("http://x/api/media-assets"))).status).toBe(200);
    expect((await mediaFolders.GET()).status).toBe(200);
  });

  it("media alone is refused an upload with 403", async () => {
    signInWith(["media"]);
    const res = await mediaApi.POST(new Request("http://x/api/media", { method: "POST", body: new FormData() }));
    expect(res.status).toBe(403);
  });

  it("Inventory and Configure with Media View are refused the connected Google Drive with 403", async () => {
    signInWith(["inventory", "inventory-edit", "configure", "configure-edit", "media"]);
    const search = await driveBrowse.GET(new Request("http://x/api/media/drive/browse?q=report"));
    expect(search.status).toBe(403);
    expect(JSON.stringify(await search.json())).not.toContain("report.pdf");
    const resolved = await driveResolve.GET(
      new Request("http://x/api/media/drive/resolve?url=https://drive.google.com/file/d/file-1/view"),
    );
    expect(resolved.status).toBe(403);
  });

  it("Media: make changes searches the connected Google Drive", async () => {
    signInWith(["media", "media-edit"]);
    const search = await driveBrowse.GET(new Request("http://x/api/media/drive/browse?q=report"));
    expect(search.status).toBe(200);
    expect(JSON.stringify(await search.json())).toContain("report.pdf");
  });
});

describe("Products › Categories uploads the images it picks", () => {
  const upload = () => mediaApi.POST(new Request("http://x/api/media", { method: "POST", body: new FormData() }));

  it("products and categories, closed over requires, can upload", async () => {
    signInWith([...applyRequires(["products", "categories"])]);
    expect(await outcome(upload)).toBe("served");
  });

  it("products alone, closed over requires, is refused an upload with 403", async () => {
    signInWith([...applyRequires(["products"])]);
    expect((await upload()).status).toBe(403);
  });
});

describe("Partner commissions View cannot record a payout", () => {
  it("partner-commissions alone is refused recordPayoutAction, in words", async () => {
    signInWith(["partner-commissions"]);
    await expect(payouts.recordPayoutAction(form({ partner_id: ID, amount: "10.00", paid_on: "2026-12-21" }))).rejects.toThrow(
      REFUSAL,
    );
  });
});
