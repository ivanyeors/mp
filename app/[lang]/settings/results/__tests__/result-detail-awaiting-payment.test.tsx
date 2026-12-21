// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@/components/block-editor/__tests__/dom";

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "r1" }),
  usePathname: () => "/en-sg/settings/results/r1",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: ReactNode }) => (
    <select value={value} onChange={(e) => onValueChange(e.target.value)}>
      <option value="" />
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: ReactNode }) => <option value={value}>{children}</option>,
}));
vi.mock("@/components/spatial/use-pillow-fit", () => ({
  usePillowFit: () => ({}),
  useBolsterFit: () => ({}),
  useItemMaps: () => ({ itemSubtypes: new Map(), itemSizes: new Map(), itemDims: new Map() }),
  useCut: () => ({ setCut: () => {}, onDiveChange: () => {} }),
}));
vi.mock("../[id]/filling-mix-workbench", () => ({
  FillingMixWorkbench: ({ notice, picker, packList }: { notice?: ReactNode; picker?: ReactNode; packList?: ReactNode }) => (
    <div>
      {notice}
      {picker}
      {packList}
    </div>
  ),
  WorkbenchTile: ({ title, aside }: { title: string; aside?: ReactNode }) => <section aria-label={title}>{aside}</section>,
}));

const { default: ResultDetailPage } = await import("../[id]/result-detail-client");

type Held = { url: string; method: string; answer: (body: unknown) => Promise<void> };
let held: Held[] = [];
beforeEach(() => {
  held = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(
      (url: string, init?: RequestInit) =>
        new Promise((resolve) => {
          held.push({
            url: String(url),
            method: init?.method ?? "GET",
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
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  vi.unstubAllGlobals();
});


const mount = async (response: Record<string, unknown>, order: Record<string, unknown>) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <ResultDetailPage
        initialData={
          {
            detail: {
              response: {
                id: "r1",
                product_type: "pillow",
                suggested_size: "M",
                suggested_tier: "basic",
                assigned_size: null,
                assigned_tier: null,
                suggested_length: null,
                assigned_length: null,
                filling_template_id: null,
                filling_fingerprint: null,
                recommendation_record: null,
                data: null,
                created_at: "2026-12-16T02:00:00Z",
                updated_at: "2026-12-16T02:00:00Z",
                ...response,
              },
              order_number: "MP-20261216-0005",
              order: { id: "o1", total: 396, currency: "SGD", delivered_at: null, ...order },
              suggestion: null,
            },
            assignPrep: null,
            fillingItems: [],
            canEdit: true,
            fillingMix: null,
          } as never
        }
      />,
    ),
  );
};

const orderCard = () => [...host.querySelectorAll("h2")].find((h) => h.textContent === "Order")!.closest("div")!.parentElement!;
const pills = () => [...orderCard().querySelectorAll("span.rounded-full")].map((s) => s.textContent);

describe("Result detail: a Result whose Order waits for payment", () => {
  it("shows Awaiting payment in place of the Order's status, and the note links to the Order to take payment", async () => {
    await mount({ status: "awaiting_payment", order_id: "o1" }, { status: "pending", paid_at: null });

    expect(pills()).toContain("Awaiting payment");
    expect(pills()).not.toContain("pending");
    const note = orderCard().querySelector("[data-awaiting-payment]");
    expect(note?.textContent).toContain("paid through Order MP-20261216-0005");
    expect(note?.querySelector("a")?.getAttribute("href")).toBe("/en-sg/settings/orders/o1");
    expect(orderCard().textContent).not.toContain("Delivered:");
  });

  it("shows the Order's own status and no note once the Result is paid", async () => {
    await mount({ status: "captured", order_id: "o1" }, { status: "confirmed", paid_at: "2026-12-16T03:00:00Z" });

    expect(pills()).toContain("confirmed");
    expect(pills()).not.toContain("Awaiting payment");
    expect(orderCard().querySelector("[data-awaiting-payment]")).toBeNull();
    expect(orderCard().textContent).toContain("Delivered:");
  });

  it("offers no Delete while the Result is awaiting payment, and Delete again once it is not", async () => {
    const deleteButtons = () =>
      [...host.querySelectorAll("button")].filter((b) => /^Delete( result)?$/.test(b.textContent?.trim() ?? ""));

    await mount({ status: "awaiting_payment", order_id: "o1" }, { status: "pending", paid_at: null });
    expect(deleteButtons()).toHaveLength(0);

    act(() => root?.unmount());
    host.remove();
    await mount({ status: "draft", order_id: null }, {});
    expect(deleteButtons().length).toBeGreaterThan(0);
  });
});
