// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@/components/block-editor/__tests__/dom";

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "o1" }),
  usePathname: () => "/en-sg/settings/orders/o1",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock("@/components/ui/select", () => ({
  Select: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: () => null,
  SelectGroupLabel: () => null,
  SelectItem: () => null,
}));
vi.mock("../easyship-fulfilment", () => ({ EasyshipFulfilment: () => null }));

const { default: OrderDetailPage } = await import("../order-detail-client");

let root: Root | null = null;
let host: HTMLElement;
const errors = vi.spyOn(console, "error");
beforeEach(() => {
  errors.mockReset();
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  vi.unstubAllGlobals();
});

const NECK = 62;
const ADDRESS = { recipient: "Mei Tan", line1: "5 Fernbrook Road", city: "Singapore", postal_code: "534999", country: "SG" };
const cell = (slot: number, item_id: number, made_of_item_id?: number) => ({
  section: "center",
  sub_section: "back",
  slot,
  item_id,
  ...(made_of_item_id ? { made_of_item_id } : {}),
});

async function open(snapshot: unknown, over: Record<string, unknown> = {}) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const order = {
    id: "o1",
    order_number: "MP-20260913-0001",
    email: "mei.tan@example.com",
    status: "delivered",
    paid_at: "2026-09-13T02:00:00Z",
    subtotal: 396,
    total: 396,
    currency: "SGD",
    shipping_address: ADDRESS,
    billing_address: ADDRESS,
    created_at: "2026-09-13T02:00:00Z",
    updated_at: "2026-09-13T02:00:00Z",
    order_items: [
      {
        id: "i1",
        order_id: "o1",
        product_title: "Custom Mpillow M premium",
        variant_title: null,
        sku: "X",
        quantity: 1,
        unit_price: 396,
        total_price: 396,
        customization_snapshot: snapshot,
        ...over,
      },
    ],
  };
  const initialData = {
    order: { ok: true, margin: null, row: order },
    timeline: { ok: true, rows: [], events: [] },
    mpConfigLinks: { ok: true, responses: [] },
    paymentLink: null,
  };
  await act(async () => root!.render(<OrderDetailPage canEdit canRefund initialData={initialData as never} />));
  return host.textContent ?? "";
}

const resultSnapshot = (lines: Record<string, unknown>[], placements: unknown[] = []) => ({
  result_id: "r1",
  product_type: "pillow",
  assigned_size: "M",
  assigned_tier: "premium",
  assigned_length: null,
  filling_template_id: 7,
  filling_template_name: "Type-8",
  filling_placements: placements,
  preference_lines: [],
  addon_lines: [],
  build_lines: lines,
  pricing: { goods: 396, services: 0, subtotal: 396, discount: 0, shipping: 0, tax: 0, total: 396 },
});

const neckLine = (over: Record<string, unknown> = {}) => ({
  item_id: NECK,
  quantity: 1,
  role: "filling",
  category: "filling",
  name: "Cervical Neck Support (M)",
  ...over,
});

describe("Order page: the filling a neck support is made of", () => {
  it("names each of two neck supports with different fillings, in the lines and in the breakdown, with no key clash", async () => {
    const text = await open(
      resultSnapshot(
        [neckLine({ made_of_item_id: 60, made_of_name: "6D+ S" }), neckLine({ made_of_item_id: 67, made_of_name: "6D S" })],
        [cell(1, NECK, 60), cell(2, NECK, 67)],
      ),
    );
    expect(text.match(/Cervical Neck Support \(M\), made of 6D\+ S/g)).toHaveLength(2);
    expect(text.match(/Cervical Neck Support \(M\), made of 6D S/g)).toHaveLength(2);
    expect(text).toContain("Cervical Neck Support (M), made of 6D+ S; Cervical Neck Support (M), made of 6D S");
    expect(text).not.toContain("not chosen");
    expect(errors.mock.calls.flat().join(" ")).not.toMatch(/same key/);
  });

  it("opens an Order saved before the choice existed, and says the filling was not chosen", async () => {
    const text = await open(
      resultSnapshot(
        [neckLine({ name: "Cervical Neck Support" }), { item_id: 67, quantity: 2, role: "filling", category: "filling", name: "6D S" }],
        [cell(1, NECK), cell(2, 67)],
      ),
    );
    expect(text.match(/Cervical Neck Support, filling not chosen/g)).toHaveLength(2);
    expect(text).toContain("6D S (filling)×2");
    expect(text).not.toContain("Item #");
  });

  it("names a neck support bought on its own as an Add-on, and asks nothing of it", async () => {
    const text = await open(resultSnapshot([neckLine({ role: "addon", category: undefined, name: "Cervical Neck Support" })]));
    expect(text).toContain("Add-onsCervical Neck Support×1");
    expect(text).not.toContain("not chosen");
  });

  it("opens an Order that bought one as a product, and names it", async () => {
    const text = await open(null, { product_title: "Cervical Neck Support", variant_title: "M" });
    expect(text).toContain("Cervical Neck Support");
    expect(text).not.toContain("not chosen");
  });

  it("reads the same words on a Staff order's build, old and new", async () => {
    const staff = (filling_lines: unknown[], filling_placements: unknown[]) => ({
      source: "staff_order",
      product_type: "pillow",
      pillow_product_id: 8,
      bolster_variant: null,
      filling_template_id: null,
      filling_template_name: null,
      based_on_template: null,
      filling_placements,
      config_lines: [],
      filling_lines,
      total_addon_price: 0,
      summary: "",
    });
    const text = await open(
      staff(
        [
          { item_id: NECK, subtype: "", name: "Cervical Neck Support M", quantity: 1 },
          { item_id: NECK, made_of_item_id: 60, made_of_name: "6D+ S", subtype: "", name: "Cervical Neck Support (M)", quantity: 1 },
        ],
        [cell(1, NECK), cell(2, NECK, 60)],
      ),
      { customization_id: "c1" },
    );
    expect(text).toContain("1x Cervical Neck Support M, filling not chosen");
    expect(text).toContain("1x Cervical Neck Support (M), made of 6D+ S");
    expect(text).toContain("Cervical Neck Support M, filling not chosen; Cervical Neck Support (M), made of 6D+ S");
  });
});
