// @vitest-environment jsdom
import { click, settle, until } from "@/components/block-editor/__tests__/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CouriersStatus, ShippingMethod } from "../shipping-client";

vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg/settings/shipping",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));

const { default: SettingsShippingPage } = await import("../shipping-client");

const METHODS: ShippingMethod[] = [
  {
    id: "m1",
    slug: "standard",
    content: { "en-US": { name: "Standard", description: "Delivered by courier", estimated_days: "About 2 weeks" } },
    base_rate: 8,
    free_above: 150,
    currency: "SGD",
    countries: ["SG", "MY"],
    is_active: true,
    position: 0,
    rate_source: "flat",
  },
  {
    id: "m2",
    slug: "worldwide",
    content: { "en-US": { name: "Worldwide" } },
    base_rate: 0,
    free_above: null,
    currency: "SGD",
    countries: ["SG"],
    is_active: true,
    position: 1,
    rate_source: "easyship",
    easyship_strategy: "cheapest",
    markup_percent: 0,
    markup_fixed: 0,
    rate_rounding: 0,
  },
];
const COURIERS: CouriersStatus = {
  environment: "sandbox",
  boxes: 2,
  unboxed: [],
  unreadable: null,
  href: "/en-sg/settings/shipping/couriers",
  canEdit: false,
};
const RATE = {
  courier_service_id: "c1",
  courier_name: "Courier",
  umbrella_name: null,
  total_charge: 20,
  currency: "SGD",
  min_days: 3,
  max_days: 5,
  cost_rank: 1,
  delivery_time_rank: 1,
  value_for_money_rank: 1,
};

let writes: { url: string; method: string }[] = [];
let root: Root | null = null;
beforeEach(() => {
  writes = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method && init.method !== "GET" && url !== "/api/shop/shipping/settings/test") writes.push({ url, method: init.method });
      const body = url === "/api/shop/shipping/settings/test" ? { ok: true, rates: [RATE] } : { ok: true, rows: METHODS };
      return { ok: true, status: 200, json: async () => body };
    }),
  );
});
afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  await settle();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

async function mount(canEdit: boolean, couriers: CouriersStatus | null = COURIERS) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <SettingsShippingPage
        initialData={{ ok: true, rows: METHODS }}
        couriers={couriers}
        environment="sandbox"
        studios={[]}
        canEdit={canEdit}
      />,
    ),
  );
  await settle();
}

const buttons = (scope: ParentNode = document) => [...scope.querySelectorAll<HTMLButtonElement>("button")];
const buttonTexts = (scope: ParentNode = document) => buttons(scope).map((b) => b.textContent?.trim() ?? "");
const byText = (text: string) => buttons().find((b) => b.textContent?.trim() === text);
const enabledFields = (scope: ParentNode) =>
  [...scope.querySelectorAll<HTMLElement>("input, textarea, select, [role='switch'], [role='combobox'], [aria-haspopup]")]
    .filter((el) => !el.matches(":disabled") && el.getAttribute("aria-disabled") !== "true")
    .map((el) => el.id || el.getAttribute("aria-label") || el.outerHTML.slice(0, 80));

async function openMethod(label: "Edit" | "View") {
  await click(buttons().find((b) => b.textContent?.trim() === label)!);
  return until(() => document.querySelector<HTMLElement>('[role="dialog"]'));
}

async function checkCoverage() {
  await click(byText("Coverage")!);
  await click(await until(() => buttons().find((b) => /^Check \d+ countries$/.test(b.textContent?.trim() ?? ""))));
  await until(() => buttons().find((b) => /^Check \d+ countries$/.test(b.textContent?.trim() ?? "")), 500);
  await settle();
}

describe("Shipping methods without shipping-edit", () => {
  it("lists the methods with View and no Add method or Delete", async () => {
    await mount(false);
    expect(document.body.textContent).toContain("Standard");
    expect(document.body.textContent).toContain("Worldwide");
    expect(byText("Add method")).toBeUndefined();
    expect(document.querySelector('[aria-label^="Delete "]')).toBeNull();
    expect(buttonTexts().filter((t) => t === "View")).toHaveLength(2);
    expect(buttonTexts().filter((t) => t === "Edit")).toHaveLength(0);
  });

  it("opens a method to view with every field disabled and no Save", async () => {
    await mount(false);
    const sheet = await openMethod("View");
    expect(sheet.querySelector("h2")?.textContent).toBe("Shipping method");
    expect(sheet.querySelector<HTMLInputElement>("#slug")?.value).toBe("standard");
    expect(enabledFields(sheet)).toEqual([]);
    expect(sheet.querySelector('[title="SG"]')?.matches(":disabled")).toBe(true);
    expect(new Set(buttons(sheet).filter((b) => !b.matches(":disabled")).map((b) => b.textContent?.trim()))).toEqual(
      new Set(["English", "中文", "Close"]),
    );
    expect(buttonTexts(sheet).filter((t) => /Save/.test(t))).toEqual([]);
    expect(writes).toEqual([]);
  });

  it("checks coverage but offers no Add countries to a method", async () => {
    await mount(false);
    await checkCoverage();
    expect(document.body.textContent).toContain("countries have a courier");
    expect(document.body.textContent).not.toContain("Offer the covered countries with");
    expect(buttonTexts().filter((t) => /^Add \d+ countr/.test(t))).toEqual([]);
    expect(writes).toEqual([]);
  });

  it("links the Couriers card as View, and hides it from staff without the Couriers tab", async () => {
    await mount(false);
    const card = document.querySelector<HTMLAnchorElement>('a[href="/en-sg/settings/shipping/couriers"]')!;
    expect(card.textContent).toContain("View");
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    await mount(false, null);
    expect(document.querySelector('a[href="/en-sg/settings/shipping/couriers"]')).toBeNull();
  });
});

describe("Shipping methods with shipping-edit", () => {
  it("keeps Add method, Delete and an editable sheet with Save", async () => {
    await mount(true, { ...COURIERS, canEdit: true });
    expect(byText("Add method")).toBeDefined();
    expect(document.querySelector('[aria-label="Delete Standard"]')).not.toBeNull();
    expect(document.querySelector('a[href="/en-sg/settings/shipping/couriers"]')?.textContent).toContain("Manage");
    const sheet = await openMethod("Edit");
    expect(sheet.querySelector("h2")?.textContent).toBe("Edit shipping method");
    expect(enabledFields(sheet)).toEqual(expect.arrayContaining(["slug", "is_active"]));
    expect(buttonTexts(sheet)).toContain("Save shipping method");
  });

  it("offers the covered countries to a live-rate method", async () => {
    await mount(true);
    await checkCoverage();
    expect(document.body.textContent).toContain("Offer the covered countries with");
  });
});
