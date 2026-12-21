// @vitest-environment jsdom
import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { usePageCanEdit } from "@/components/settings/page-can-edit";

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

const { default: InventoryLayout } = await import("../layout");
const { default: ConfigureLayout } = await import("../configure/layout");

function Probe() {
  return <span>{usePageCanEdit() ? "can edit" : "view only"}</span>;
}

async function rendered(who: string, page: "inventory" | "configure" = "inventory") {
  h.identity = { id: `auth-${who}`, email: `${who}@x.test` };
  const inner =
    page === "configure"
      ? await ConfigureLayout({ children: <Probe />, params: Promise.resolve({ lang: "en" }) })
      : <Probe />;
  const tree = await InventoryLayout({ children: inner });
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => root.render(tree as ReactElement));
  const text = host.textContent;
  act(() => root.unmount());
  return text;
}

beforeEach(() => {
  delete process.env.ADMIN_BOOTSTRAP_EMAILS;
  const member = (id: string) => ({ id, email: `${id}@x.test`, role_id: `r-${id}`, is_active: true, auth_user_id: `auth-${id}` });
  h.db = {
    admin_roles: [
      { id: "r-viewer", key: "viewer", name: "viewer", is_system: false, grants_all: false, permissions: ["inventory"] },
      {
        id: "r-editor",
        key: "editor",
        name: "editor",
        is_system: false,
        grants_all: false,
        permissions: ["inventory", "inventory-edit"],
      },
      {
        id: "r-stocker",
        key: "stocker",
        name: "stocker",
        is_system: false,
        grants_all: false,
        permissions: ["inventory", "inventory-edit", "configure"],
      },
      {
        id: "r-configurer",
        key: "configurer",
        name: "configurer",
        is_system: false,
        grants_all: false,
        permissions: ["inventory", "configure", "configure-edit"],
      },
    ],
    admin_users: [member("viewer"), member("editor"), member("stocker"), member("configurer")],
  };
});

describe("Inventory layout", () => {
  it("tells the page it is view only for inventory without inventory-edit", async () => {
    expect(await rendered("viewer")).toBe("view only");
  });

  it("tells the page it can edit for inventory-edit", async () => {
    expect(await rendered("editor")).toBe("can edit");
  });
});

describe("Configure pages inside the Inventory layout", () => {
  it("are view only for inventory-edit without configure-edit", async () => {
    expect(await rendered("stocker", "configure")).toBe("view only");
  });

  it("can edit for configure-edit without inventory-edit", async () => {
    expect(await rendered("configurer", "configure")).toBe("can edit");
  });
});
