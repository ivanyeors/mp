// @vitest-environment jsdom
import { click, settle } from "@/components/block-editor/__tests__/dom";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrdersInitialData } from "../orders-client";

vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg/settings/orders",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: ReactNode }) => (
    <select value={value} onChange={(e) => onValueChange(e.target.value)}>
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: ReactNode }) => <option value={value}>{children}</option>,
}));

const { default: SettingsOrdersPage } = await import("../orders-client");

type Row = NonNullable<OrdersInitialData["list"]>["rows"][number];
const row = (orderNumber: string): Row =>
  ({
    id: orderNumber,
    order_number: orderNumber,
    email: `${orderNumber}@example.com`,
    status: "pending",
    total: 100,
    shipping_address: null,
    partner_id: null,
    items_count: 1,
    created_at: "2026-11-01T00:00:00Z",
  }) as unknown as Row;

const initialData: OrdersInitialData = {
  dashboard: {
    ok: true,
    stats: { total_orders: 100, revenue: 0, avg_order_value: 0, total_revenue: 0, average_order_value: 0, pending_orders: 0, total_gross_margin: 0, avg_margin_pct: null },
  },
  list: { ok: true, rows: [row("P1")], total: 100, page: 1, limit: 20 },
};

let requests: { params: URLSearchParams; answer: (rows: Row[], total?: number) => Promise<void> }[];

let root: Root | null = null;
beforeEach(async () => {
  requests = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      if (url.startsWith("/api/shop/orders/dashboard")) {
        return Promise.resolve({ ok: true, json: async () => ({ stats: initialData.dashboard!.stats }) });
      }
      const params = new URL(url, "http://x").searchParams;
      return new Promise((resolve) => {
        requests.push({
          params,
          answer: async (rows, total = 100) => {
            await act(async () => resolve({ ok: true, json: async () => ({ ok: true, rows, total }) }));
            await settle();
          },
        });
      });
    }),
  );
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<SettingsOrdersPage initialData={initialData} canSeeCost />));
  await settle(400);
});
afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  await settle();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

async function chooseStatus(value: string) {
  const el = document.querySelector("select")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
const now = new Date();
const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
async function setDate(edge: "Start date" | "End date", ymd: string) {
  const pill = document.querySelector('[data-slot="date-range-picker"]')!;
  const button = [...pill.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.startsWith(`${edge}:`));
  await click(button!);
  await clickDay(ymd);
}
async function clickDay(ymd: string) {
  await click(document.querySelector<HTMLButtonElement>(`td[data-day="${ymd}"] button`)!);
  await settle();
}
async function goToPage(n: number) {
  const link = [...document.querySelectorAll<HTMLAnchorElement>("a")].find((a) => a.textContent === String(n));
  await click(link!);
}
const activePage = () => document.querySelector('[aria-current="page"]')?.textContent;
const tableRows = () => [...document.querySelectorAll("tbody tr")].map((tr) => tr.textContent);
const asked = (from = 0) => requests.slice(from).map((r) => `${r.params.get("page")}:${r.params.get("status") ?? "all"}`);

describe("Orders list", () => {
  it("sends one request, for page 1, when the status changes on page 3", async () => {
    await goToPage(3);
    expect(asked()).toEqual(["3:all"]);
    await requests[0].answer([row("P3")]);

    await chooseStatus("shipped");
    expect(asked(1)).toEqual(["1:shipped"]);
    await requests[1].answer([row("S1")]);
    expect(activePage()).toBe("1");
    expect(tableRows()).toEqual([expect.stringContaining("#S1")]);
  });

  it("sends one request, for page 1, when a date changes on page 3", async () => {
    await goToPage(3);
    await requests[0].answer([row("P3")]);

    await setDate("Start date", `${thisMonth}-01`);
    expect(requests).toHaveLength(1);
    await click([...document.querySelectorAll("button")].find((b) => b.textContent === "No end date")!);
    await settle();
    expect(requests.slice(1).map((r) => `${r.params.get("page")}:${r.params.get("date_from")}`)).toEqual([`1:${thisMonth}-01`]);
    await requests[1].answer([row("D1")]);
    expect(activePage()).toBe("1");
  });

  it("stays on page 3 when the status already chosen is picked again", async () => {
    await goToPage(3);
    await requests[0].answer([row("P3")]);

    await chooseStatus("all");
    expect(asked()).toEqual(["3:all"]);
    expect(activePage()).toBe("3");
    expect(tableRows()).toEqual([expect.stringContaining("#P3")]);
  });

  it("shows the newest request's rows when an older one answers last", async () => {
    await goToPage(2);
    await goToPage(3);
    expect(asked()).toEqual(["2:all", "3:all"]);
    await requests[1].answer([row("P3")]);
    await requests[0].answer([row("P2")]);
    expect(activePage()).toBe("3");
    expect(tableRows()).toEqual([expect.stringContaining("#P3")]);
  });

  it("never asks for an end before the start: a later start waits for a new end", async () => {
    await setDate("End date", `${thisMonth}-05`);
    const before = requests.length;
    await setDate("Start date", `${thisMonth}-20`);
    await clickDay(`${thisMonth}-20`);
    expect(requests).toHaveLength(before + 1);
    const last = requests.at(-1)!.params;
    expect([last.get("date_from"), last.get("date_to")]).toEqual([`${thisMonth}-20`, `${thisMonth}-20`]);
  });
});

describe("Custom builds and Needs attention filters", () => {
  const pressFilter = async (name: string) => {
    const button = [...document.querySelectorAll("button")].find((b) => b.textContent === name)!;
    await click(button);
    return button;
  };
  const filterParams = (from = 0) =>
    requests.slice(from).map((r) => `${r.params.get("page")}:${r.params.get("status") ?? "all"}:${r.params.get("custom") ?? "-"}:${r.params.get("attention") ?? "-"}`);

  it("keeps both filters in the one request, with the status, from page 1", async () => {
    await goToPage(3);
    await requests[0].answer([row("P3")]);

    const custom = await pressFilter("Custom builds");
    expect(custom.getAttribute("aria-pressed")).toBe("true");
    expect(filterParams(1)).toEqual(["1:all:1:-"]);
    await requests[1].answer([row("C1")]);

    await chooseStatus("confirmed");
    expect(filterParams(2)).toEqual(["1:confirmed:1:-"]);
    await requests[2].answer([row("C2")]);

    await pressFilter("Needs attention");
    expect(filterParams(3)).toEqual(["1:confirmed:1:1"]);
    await requests[3].answer([row("C3")]);

    await pressFilter("Custom builds");
    expect(filterParams(4)).toEqual(["1:confirmed:-:1"]);
  });

  it("shows a row's build spec and its Needs attention flag", async () => {
    await pressFilter("Needs attention");
    await requests[0].answer([
      { ...row("F1"), needs_attention: true, build_spec: "Mpillow Premium, size M + Mbolster, medium length" } as Row,
      row("F2"),
    ]);
    const [flagged, plain] = tableRows();
    expect(flagged).toContain("Mpillow Premium, size M + Mbolster, medium length");
    expect(flagged).toContain("Needs attention");
    expect(plain).not.toContain("Needs attention");
  });
});

describe("the paid-only view the sidebar opens", () => {
  it("shows it is on, asks for attention=paid, and the toggle goes off then to every flagged Order", async () => {
    act(() => root!.unmount());
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    requests = [];
    act(() =>
      root!.render(
        <SettingsOrdersPage
          initialData={initialData}
          initialFilters={{ attention: "paid", custom: false, status: "all" }}
          canSeeCost
        />,
      ),
    );
    await settle(400);
    const toggle = () =>
      [...host.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Needs attention"))!;
    expect(toggle().textContent).toBe("Needs attention: paid only");
    expect(toggle().getAttribute("aria-pressed")).toBe("true");

    await goToPage(2);
    expect(requests.map((r) => r.params.get("attention"))).toEqual(["paid"]);
    await requests[0].answer([row("A2")]);

    await click(toggle());
    expect(toggle().textContent).toBe("Needs attention");
    expect(toggle().getAttribute("aria-pressed")).toBe("false");
    expect(requests[1].params.get("attention")).toBeNull();
    await requests[1].answer([row("A3")]);

    await click(toggle());
    expect(toggle().textContent).toBe("Needs attention");
    expect(requests[2].params.get("attention")).toBe("1");
  });
});

describe("the Orders in progress view the sidebar opens", () => {
  it("keeps status=in_progress on the next page it asks for", async () => {
    act(() => root!.unmount());
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    requests = [];
    act(() =>
      root!.render(
        <SettingsOrdersPage
          initialData={initialData}
          initialFilters={{ attention: "off", custom: false, status: "in_progress" }}
          canSeeCost
        />,
      ),
    );
    await settle(400);
    await goToPage(2);
    expect(requests.map((r) => r.params.get("status"))).toEqual(["in_progress"]);
  });
});
