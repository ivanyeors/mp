// @vitest-environment jsdom
import { act, type ReactElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { usePageCanEdit } from "@/components/settings/page-can-edit";
import { useCanUploadMedia } from "@/components/ui/media-upload";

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
vi.mock("next/navigation", () => ({ usePathname: () => "/en-sg/settings/inventory/configure" }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/components/product-builder/overlay-workbench", () => ({
  OverlayWorkbench: ({ canUpload }: { canUpload: boolean }) => <span>{canUpload ? "workbench uploads" : "workbench picks only"}</span>,
}));

const { default: InventoryLayout } = await import("../layout");
const { default: ConfigureLayout } = await import("../configure/layout");
const { ProductVisualize } = await import("../configure/product-visualize");

function Probe() {
  return <span>{`${usePageCanEdit() ? "can edit" : "view only"}, ${useCanUploadMedia() ? "uploads" : "picks only"}`}</span>;
}

async function rendered(who: string, inner: () => Promise<ReactNode> | ReactNode = () => <Probe />) {
  h.identity = { id: `auth-${who}`, email: `${who}@x.test` };
  const tree = await InventoryLayout({ children: await inner() });
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => root.render(tree as ReactElement));
  await act(async () => {});
  const text = host.textContent;
  act(() => root.unmount());
  return text;
}

const configure = (page: ReactNode) => () =>
  ConfigureLayout({ children: page, params: Promise.resolve({ lang: "en-sg" }) });

const role = (id: string, permissions: string[]) => ({ id: `r-${id}`, key: id, name: id, is_system: false, grants_all: false, permissions });
const member = (id: string) => ({ id, email: `${id}@x.test`, role_id: `r-${id}`, is_active: true, auth_user_id: `auth-${id}` });

beforeEach(() => {
  delete process.env.ADMIN_BOOTSTRAP_EMAILS;
  h.db = {
    admin_roles: [
      role("stocker", ["inventory", "inventory-edit", "media"]),
      role("stock-uploader", ["inventory", "inventory-edit", "media", "media-edit"]),
      role("configurer", ["inventory", "configure", "configure-edit", "media"]),
      role("configure-uploader", ["inventory", "configure", "configure-edit", "media", "media-edit"]),
    ],
    admin_users: [member("stocker"), member("stock-uploader"), member("configurer"), member("configure-uploader")],
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ ok: true, items: [], subtypes: [], overrides: [] }))),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the Inventory layout sets both Edit and Upload for the page", () => {
  it("Inventory Edit with Media View: edits the item, picks its image, no upload", async () => {
    expect(await rendered("stocker")).toBe("can edit, picks only");
  });

  it("Inventory Edit with Media: make changes: edits and uploads", async () => {
    expect(await rendered("stock-uploader")).toBe("can edit, uploads");
  });
});

describe("Configure pages inside it keep Upload from media-edit", () => {
  it("Configure Edit with Media View: Configure's Edit applies, upload does not", async () => {
    expect(await rendered("configurer", configure(<Probe />))).toBe("can edit, picks only");
  });

  it("Configure Edit with Media: make changes: uploads", async () => {
    expect(await rendered("configure-uploader", configure(<Probe />))).toBe("can edit, uploads");
  });

  it("the overlay workbench's image picker gets it", async () => {
    expect(await rendered("configurer", configure(<ProductVisualize />))).toContain("workbench picks only");
    expect(await rendered("configure-uploader", configure(<ProductVisualize />))).toContain("workbench uploads");
  });
});
