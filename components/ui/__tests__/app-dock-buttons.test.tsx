// @vitest-environment jsdom
import { click, settle } from "@/components/block-editor/__tests__/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ pathname: "/en-sg" }));

vi.mock("@/lib/persistent-load", () => import("./persistent-load-stub"));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));
vi.mock("@/lib/supabase/browser", () => ({
  createSupabaseBrowserClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }),
    },
  }),
}));
vi.mock("next/dynamic", () => ({
  default: (loader: () => unknown) => {
    if (!/bubble-menu/.test(String(loader))) return () => null;
    const BubbleMenu = ({ open, items }: { open: boolean; items: { label: string; href?: string }[] }) =>
      open ? (
        <div>
          {items.map((i) => (
            <a key={i.label} data-menu-item href={i.href}>
              {i.label}
            </a>
          ))}
        </div>
      ) : null;
    return BubbleMenu;
  },
}));

const { AppDock } = await import("../app-dock");
const { OPEN_BOOK_APPOINTMENT_EVENT } = await import("@/lib/book-appointment");

let root: Root | null = null;
async function mountDock(pathname: string) {
  nav.pathname = pathname;
  vi.stubGlobal("fetch", vi.fn(async () => ({ json: async () => ({}) })));
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(<AppDock />));
}
afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  await settle();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const dockButtons = () =>
  [...document.querySelectorAll('[role="toolbar"] :is(a, button)')].map((el) => el.textContent);
const dockButton = (label: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="toolbar"] :is(a, button)')].find((el) => el.textContent === label)!;
const menuItems = () =>
  [...document.querySelectorAll("[data-menu-item]")].map((el) => [el.textContent, el.getAttribute("href")]);

describe("AppDock's text buttons", () => {
  it("shows only Customise, Schedule and Menu on a marketing page", async () => {
    await mountDock("/en-sg");
    expect(dockButtons()).toEqual(["Customise", "Schedule", "Menu"]);
  });

  it("asks which product to customise", async () => {
    await mountDock("/en-sg");
    await click(dockButton("Customise"));
    expect(menuItems()).toEqual([
      ["Basic", "/en-sg/mp-basic"],
      ["Premium", "/en-sg/mp-config"],
      ["Mbolster", "/en-sg/mbolster-config"],
    ]);
  });

  it("opens the main menu, not the product choice, from Menu", async () => {
    await mountDock("/en-sg");
    await click(dockButton("Menu"));
    expect(menuItems().map(([label]) => label)).toContain("Shop");
    expect(menuItems()).toHaveLength(8);
  });

  it("opens booking from Schedule", async () => {
    await mountDock("/en-sg");
    const opened = vi.fn();
    window.addEventListener(OPEN_BOOK_APPOINTMENT_EVENT, opened);
    await click(dockButton("Schedule"));
    window.removeEventListener(OPEN_BOOK_APPOINTMENT_EVENT, opened);
    expect(opened).toHaveBeenCalledOnce();
  });

  it("keeps Home where the page has no logo to go home by", async () => {
    await mountDock("/en-sg/account");
    expect(dockButtons()).toEqual(["Home", "Customise", "Menu"]);
  });
});
