// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ pathname: "/en-sg/faq" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

const { LateAdminPanelDock } = await import("../app-dock-admin-late");
const { AdminPanelDock } = await import("../app-dock-admin");

let root: Root;
beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

it.each([
  ["/en-sg/settings/no-such-page", 1],
  ["/zh-sg/settings", 1],
  ["/en-sg/settings/login", 0],
  ["/en-sg/no-such-page", 0],
])("%s has %i Admin Panel dock(s), in its layout or on the page that stands in for it", async (pathname, docks) => {
  nav.pathname = pathname;
  for (const Dock of [AdminPanelDock, LateAdminPanelDock]) {
    await act(async () => root.render(<Dock />));
    await act(async () => vi.dynamicImportSettled());
    expect(document.querySelectorAll(".app-dock [role=toolbar]")).toHaveLength(docks);
  }
});
