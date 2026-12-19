// @vitest-environment jsdom
import "@/components/block-editor/__tests__/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { settle } from "@/components/block-editor/__tests__/dom";
import { AccountSidebarNav } from "../account-sidebar-nav";

const nav = vi.hoisted(() => ({ pathname: "/en-sg/account", replace: vi.fn() }));

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ replace: nav.replace, push: vi.fn(), prefetch: vi.fn() }),
}));

vi.mock("@/lib/supabase/browser", () => ({
  createSupabaseBrowserClient: () => ({
    auth: {
      getUser: () => Promise.resolve({ data: { user: { id: "u1" } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }),
    },
  }),
}));

let root: Root | null = null;
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.innerHTML = "";
});

async function mount(pathname: string) {
  nav.pathname = pathname;
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <AccountSidebarNav>
        <p data-testid="page">page</p>
      </AccountSidebarNav>,
    ),
  );
  await settle(10);
  return host;
}

const links = (host: HTMLElement) => [...host.querySelectorAll("a")].map((a) => a.textContent?.trim());

describe("AccountSidebarNav", () => {
  it("leaves /account without the sidebar: the page has its own top bar", async () => {
    const host = await mount("/en-sg/account");
    expect(host.querySelector('[data-testid="page"]')).not.toBeNull();
    expect(host.querySelector('[data-sidebar="sidebar"]')).toBeNull();
    expect(links(host)).toEqual([]);
  });

  it.each(["/en-sg/account/orders", "/en-sg/account/addresses", "/en-sg/results"])("keeps the sidebar on %s", async (pathname) => {
    const host = await mount(pathname);
    expect(host.querySelector('[data-testid="page"]')).not.toBeNull();
    expect(host.querySelector('[data-sidebar="sidebar"]')).not.toBeNull();
    expect(links(host)).toEqual(expect.arrayContaining(["Home", "Results", "Orders", "Bookings", "Addresses"]));
  });
});
