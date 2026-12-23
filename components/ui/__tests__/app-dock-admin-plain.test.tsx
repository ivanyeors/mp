// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { subscribeAdminPanelMenu } from "@/lib/auth/admin-panel-menu";
import { AdminDock } from "../app-dock-admin";
import { PlainAdminDock } from "../app-dock-admin-plain";

const screen = vi.hoisted(() => ({ phone: false }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => screen.phone }));

it.each([false, true])("has the markup of the animated dock it stands in for (phone: %s)", (phone) => {
  screen.phone = phone;
  expect(renderToStaticMarkup(<PlainAdminDock homeHref="/en-sg" />)).toBe(
    renderToStaticMarkup(<AdminDock basePathname="/settings" homeHref="/en-sg" />),
  );
});

it("opens the Admin Panel menu on a phone", async () => {
  screen.phone = true;
  const opened = vi.fn();
  const stop = subscribeAdminPanelMenu(opened);
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () => root.render(<PlainAdminDock homeHref="/en-sg" />));
  host.querySelector<HTMLElement>("[aria-label='Open Admin Panel menu']")!.click();
  expect(opened).toHaveBeenCalledOnce();
  stop();
  await act(async () => root.unmount());
});
