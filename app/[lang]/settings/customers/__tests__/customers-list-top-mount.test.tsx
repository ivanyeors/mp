// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lifecycleSummary } from "@/lib/crm/lifecycle-summary";
import type { CustomerSegment } from "@/lib/crm/segment-rules";

import "@/components/block-editor/__tests__/dom";

vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg/settings/customers",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));

const { CustomersClient } = await import("../customers-client");
const { CustomersPageTabs } = await import("../customers-page-tabs");

type Held = { url: string; answer: (body: unknown) => Promise<void> };
let held: Held[] = [];
beforeEach(() => {
  held = [];
  window.history.replaceState(null, "", "/en-sg/settings/customers");
  vi.stubGlobal(
    "fetch",
    vi.fn(
      (url: string) =>
        new Promise((resolve) => {
          held.push({
            url: String(url),
            answer: (body) =>
              act(async () => {
                resolve({ ok: true, status: 200, json: async () => body });
              }),
          });
        }),
    ),
  );
});

let root: Root | null = null;
let host: HTMLElement;
const mount = async (node: React.ReactNode) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(node));
};
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  vi.unstubAllGlobals();
});

const pastDebounce = () => act(() => new Promise<void>((r) => setTimeout(r, 400)));
const click = async (el: Element, init: MouseEventInit = {}) => {
  const event = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init });
  await act(async () => void el.dispatchEvent(event));
  return event;
};
const typeInto = (input: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const listReads = () => held.filter((h) => h.url.startsWith("/api/shop/customers")).map((h) => h.url);
const lastRead = () => [...held].reverse().find((h) => h.url.startsWith("/api/shop/customers"))!;

const customersPage = (name: string) => ({
  ok: true,
  rows: [{ id: name, first_name: name, last_name: null, email: `${name.toLowerCase()}@example.test`, lifecycle_stage: "lead" }],
  total: 1,
  page: 1,
  limit: 20,
});

const SUMMARY = lifecycleSummary([
  { stage: "lead", detail: null, undated: false, customers: 705 },
  { stage: "at_risk", detail: "lapsed", undated: false, customers: 85 },
]);

describe("the search box's clear button", () => {
  const searchBox = () => host.querySelector<HTMLInputElement>('input[aria-label="Search customers"]')!;
  const clearButton = () => host.querySelector<HTMLButtonElement>('button[aria-label="Clear search"]');

  it("empties the box and lists everyone again", async () => {
    await mount(
      <CustomersClient
        initialData={{ customers: customersPage("Mei") as never }}
        initialFilters={{ search: "mei" }}
      />,
    );
    expect(searchBox().value).toBe("mei");
    expect(host.textContent).toContain("Search: “mei”");

    await click(clearButton()!);

    expect(searchBox().value).toBe("");
    expect(clearButton()).toBeNull();
    expect(document.activeElement).toBe(searchBox());
    expect(listReads()).toEqual(["/api/shop/customers?page=1&limit=20"]);
    await lastRead().answer(customersPage("Everyone"));
    expect(host.textContent).toContain("Everyone");
    expect(host.textContent).not.toContain("Search: “mei”");
    expect(window.location.search).toBe("");
  });

  it("drops a search still being typed, so it never runs", async () => {
    await mount(<CustomersClient initialData={{ customers: customersPage("Pageone") as never }} />);
    expect(clearButton()).toBeNull();
    await typeInto(searchBox(), "mei");
    expect(clearButton()).not.toBeNull();

    await click(clearButton()!);
    await pastDebounce();

    expect(searchBox().value).toBe("");
    expect(listReads().filter((u) => u.includes("search="))).toEqual([]);
  });
});

describe("the stage chips", () => {
  const chipFor = (stage: string) => host.querySelector<HTMLAnchorElement>(`a[data-stage="${stage}"]`)!;
  const current = () => [...host.querySelectorAll('section[aria-label="Lifecycle stages"] [aria-current="true"]')].map((a) => a.getAttribute("data-stage"));
  const list = () => (
    <CustomersClient initialData={{ customers: customersPage("Pageone") as never }} lifecycle={SUMMARY} />
  );

  it("filters the list in place to the chosen stage, and choosing it again shows everyone", async () => {
    await mount(list());
    expect(current()).toEqual(["all"]);

    const event = await click(chipFor("at_risk"));
    expect(event.defaultPrevented).toBe(true);
    expect(listReads()).toEqual(["/api/shop/customers?stage=at-risk&page=1&limit=20"]);
    await lastRead().answer(customersPage("Riskone"));
    expect(host.textContent).toContain("Riskone");
    expect(current()).toEqual(["at_risk"]);
    expect(window.location.search).toBe("?stage=at-risk");

    await click(chipFor("at_risk"));
    expect(listReads().at(-1)).toBe("/api/shop/customers?page=1&limit=20");
    expect(current()).toEqual(["all"]);
  });

  it("clears the stage with All, keeping the search", async () => {
    await mount(
      <CustomersClient
        initialData={{ customers: customersPage("Mei") as never }}
        initialFilters={{ search: "mei", stage: ["lead"] }}
        lifecycle={SUMMARY}
      />,
    );
    expect(current()).toEqual(["lead"]);

    await click(chipFor("all"));

    expect(listReads()).toEqual(["/api/shop/customers?search=mei&page=1&limit=20"]);
    expect(current()).toEqual(["all"]);
  });

  it("leaves a modified click to the browser", async () => {
    await mount(list());
    let preventedByChip: boolean | null = null;
    document.addEventListener(
      "click",
      (e) => {
        preventedByChip = e.defaultPrevented;
        e.preventDefault();
      },
      { once: true },
    );
    await click(chipFor("lead"), { metaKey: true });
    expect(preventedByChip).toBe(false);
    expect(listReads()).toEqual([]);
    expect(current()).toEqual(["all"]);
  });
});

describe("the Segments row's +N more", () => {
  const segments: CustomerSegment[] = Array.from({ length: 8 }, (_, i) => ({
    id: `s${i + 1}`,
    name: `Segment ${i + 1}`,
    params: { last_order: `over:${i + 1}` },
    ignored: [],
    needsReview: false,
    count: 10,
    createdBy: null,
    createdAt: "2026-10-20T00:00:00Z",
    updatedAt: "2026-10-20T00:00:00Z",
  }));
  const names = () => [...host.querySelectorAll('section[aria-label="Segments"] a .truncate')].map((s) => s.textContent);
  const toggle = () => host.querySelector<HTMLButtonElement>('section[aria-label="Segments"] button[aria-label^="Show "]')!;

  it("expands to every Segment and collapses again", async () => {
    await mount(
      <CustomersClient initialData={{ customers: customersPage("Pageone") as never }} initialSegments={segments} canEdit />,
    );
    expect(names()).toHaveLength(5);
    expect(toggle().textContent).toBe("+3 more");
    expect(toggle().getAttribute("aria-label")).toBe("Show 3 more Segments");

    await click(toggle());
    expect(names()).toEqual(segments.map((s) => s.name));
    expect(toggle().textContent).toBe("Show fewer");
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById(toggle().getAttribute("aria-controls")!)).not.toBeNull();

    await click(toggle());
    expect(names()).toHaveLength(5);
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
  });
});

describe("the Import menu", () => {
  const page = (hrefs: { importHref?: string; importFittingsHref?: string }) => (
    <CustomersPageTabs initialView="list" canEdit={false} canEditOnlineResult={false} {...hrefs}>
      <p>Customer list</p>
    </CustomersPageTabs>
  );
  const trigger = () => [...host.querySelectorAll('button[aria-haspopup="menu"]')].find((b) => b.textContent === "Import");
  const openMenu = async () => {
    await act(async () => {
      trigger()!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0 }));
    });
    return [...document.querySelectorAll<HTMLAnchorElement>('[role="menuitem"]')].map((a) => [a.textContent, a.getAttribute("href")]);
  };

  it("offers both imports, each linking to its page", async () => {
    await mount(page({ importHref: "/en-sg/settings/customers/import", importFittingsHref: "/en-sg/settings/customers/import-fittings" }));
    expect(host.textContent).not.toContain("Import from Shopify");
    expect(host.textContent).not.toContain("Import fittings");
    expect(await openMenu()).toEqual([
      ["Customers from Shopify", "/en-sg/settings/customers/import"],
      ["Fittings", "/en-sg/settings/customers/import-fittings"],
    ]);
  });

  it("offers only the imports the viewer has an href for", async () => {
    await mount(page({ importFittingsHref: "/en-sg/settings/customers/import-fittings" }));
    expect(await openMenu()).toEqual([["Fittings", "/en-sg/settings/customers/import-fittings"]]);
  });

  it("shows no Import button without either href", async () => {
    await mount(page({}));
    expect(trigger()).toBeUndefined();
  });
});
