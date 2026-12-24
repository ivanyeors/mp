// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ pathname: "/en-sg/faq" }));
const network = vi.hoisted(() => ({ down: true }));

vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname, useRouter: () => ({ push: () => undefined }) }));
vi.mock("@/lib/warm-up", () => ({ warmUp: () => undefined, whenIdle: () => () => undefined }));
vi.mock("@/lib/persistent-load", async (original) => {
  const { persistently } = await original<typeof import("@/lib/persistent-load")>();
  return {
    persistently: (load: () => Promise<unknown>) =>
      persistently(async () => {
        if (network.down) throw new Error("ChunkLoadError");
        return load();
      }),
  };
});
const partFor = (open: boolean) => (open ? <p data-part /> : null);
vi.mock("@/components/ui/bubble-menu", () => ({ BubbleMenu: ({ open }: { open: boolean }) => partFor(open) }));
vi.mock("@/components/ui/mode-toggle-menu", () => ({ ModeToggleMenu: ({ open }: { open: boolean }) => partFor(open) }));
vi.mock("@/components/slide-in-pages/book-appointment-dialog", () => ({
  BookAppointmentDialog: ({ open }: { open: boolean }) => partFor(open),
}));
vi.mock("@/components/support/support-chat-engine", async () => {
  const { shouldOpenOnLoad } = await import("@/components/support/support-chat-root");
  return { default: () => partFor(shouldOpenOnLoad()) };
});
vi.mock("@/components/shop/cart-popover-body", () => ({ CartPopoverBody: () => null }));

let root: Root;
let host: HTMLElement;
let ui: ReactNode;

const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(50)));
const press = (el: HTMLElement) =>
  act(async () => void el.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, button: 0 })));
const tap = async (el: HTMLElement) => {
  await press(el);
  await act(async () => el.click());
  await settle();
};
const button = (name: string) =>
  [...host.querySelectorAll("button")].find((el) => (el.getAttribute("aria-label") ?? el.textContent)!.startsWith(name))!;

const FEATURES: Record<string, { trigger: string; expands: boolean; render: () => Promise<ReactNode> }> = {
  "dock menu": {
    trigger: "Menu",
    expands: true,
    render: async () => {
      const { AppDock } = await import("../app-dock");
      return <AppDock />;
    },
  },
  "booking dialog": {
    trigger: "Schedule",
    expands: false,
    render: async () => {
      const { BookAppointmentOverlay } = await import("@/components/slide-in-pages/book-appointment-overlay");
      const { openBookAppointment } = await import("@/lib/book-appointment");
      return (
        <>
          <button onClick={openBookAppointment}>Schedule</button>
          <BookAppointmentOverlay />
        </>
      );
    },
  },
  "theme menu": {
    trigger: "Toggle theme",
    expands: true,
    render: async () => {
      const { ModeToggle } = await import("../mode-toggle");
      return <ModeToggle />;
    },
  },
  cart: {
    trigger: "Shopping cart",
    expands: true,
    render: async () => {
      const { CartProvider, useCart } = await import("@/lib/shop/cart-context");
      const { CartPopover } = await import("@/components/shop/cart-popover");
      const { CartTrigger } = await import("@/components/shop/cart-trigger");
      const Shown = () => partFor(useCart().isOpen);
      return (
        <CartProvider>
          <CartPopover trigger={<CartTrigger suppressOpen />} />
          <Shown />
        </CartProvider>
      );
    },
  },
  "support chat": {
    trigger: "Chat with us",
    expands: false,
    render: async () => {
      const { SupportChatRoot } = await import("@/components/support/support-chat-root");
      return <SupportChatRoot />;
    },
  },
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  network.down = true;
  nav.pathname = "/en-sg/faq";
  history.replaceState(null, "", nav.pathname);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
  vi.stubGlobal("fetch", async () => ({ json: async () => ({}) }));
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe.each(Object.entries(FEATURES))("%s, after a failed download", (_name, { trigger, expands, render }) => {
  const shown = () => document.querySelector("[data-part]") !== null;
  const expanded = () => button(trigger).getAttribute("aria-expanded");

  beforeEach(async () => {
    ui = await render();
    await act(async () => root.render(ui));
    await tap(button(trigger));
  });

  it("is not on screen, and its button does not say that it is", () => {
    expect(shown()).toBe(false);
    if (expands) expect(expanded()).toBe("false");
  });

  it("stays closed when a retry works, and opens on the next press", async () => {
    network.down = false;
    await act(async () => void (await vi.advanceTimersByTimeAsync(3000)));
    await act(async () => vi.dynamicImportSettled());
    await settle();
    expect(shown()).toBe(false);
    await tap(button(trigger));
    await act(async () => vi.dynamicImportSettled());
    await settle();
    expect(shown()).toBe(true);
    if (expands) expect(expanded()).toBe("true");
  });

  it("stays closed when the visitor went on to type", async () => {
    await act(async () => void document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true })));
    network.down = false;
    await act(async () => void (await vi.advanceTimersByTimeAsync(60_000)));
    expect(shown()).toBe(false);
  });

  it("stays closed on another page", async () => {
    history.replaceState(null, "", "/en-sg/blog");
    network.down = false;
    await act(async () => void (await vi.advanceTimersByTimeAsync(60_000)));
    expect(shown()).toBe(false);
  });

  it("is opened, not closed, by a second tap during which it arrives", async () => {
    network.down = false;
    await press(button(trigger));
    await act(async () => void (await vi.advanceTimersByTimeAsync(3000)));
    await act(async () => vi.dynamicImportSettled());
    await act(async () => button(trigger).click());
    await act(async () => vi.dynamicImportSettled());
    await settle();
    expect(shown()).toBe(true);
  });
});
