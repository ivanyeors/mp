// @vitest-environment jsdom
import { act, type ReactElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@/components/block-editor/__tests__/dom";
import type { Permission } from "@/lib/auth/permissions";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const GRACE = "00000000-0000-4000-8000-00000000c001";
const ETHAN = "00000000-0000-4000-8000-00000000c011";
const ORDER = "00000000-0000-4000-8000-00000000c101";
const PILLOWS = "00000000-0000-4000-8000-00000000c201";
const BOLSTER = "00000000-0000-4000-8000-00000000c202";
const RESULT = "00000000-0000-4000-8000-00000000c301";
const other = (n: number) => `00000000-0000-4000-8000-00000000c1${String(n).padStart(2, "0")}`;

const h = vi.hoisted(() => ({
  permissions: [] as string[],
  db: {} as Record<string, Record<string, unknown>[]>,
  reads: [] as string[],
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "00000000-0000-4000-8000-00000000c101" }),
  usePathname: () => "/en-sg/settings/orders/00000000-0000-4000-8000-00000000c101",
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
vi.mock("@/lib/auth/admin", () => ({
  requireAdminPage: async () => ({ permissions: new Set(h.permissions) }),
}));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin: fake } = await import("@/lib/supabase/__tests__/fake-admin");
  return {
    supabaseAdmin: () => {
      const admin = fake(h.db as FakeDb);
      return {
        from: (table: string) => {
          h.reads.push(table);
          return admin.from(table);
        },
      };
    },
  };
});
vi.mock("@/lib/points/order", () => ({ readOrderPoints: async () => null }));
vi.mock("@/lib/staff-orders/link", () => ({ loadPayLinkRow: async () => null }));
vi.mock("@/lib/ecommerce/admin/order-detail", () => ({
  loadAdminOrderDetail: async () => {
    const { order_items, ...row } = h.db.orders.find((o) => o.id === ORDER)!;
    return { status: 200, body: { ok: true, row: { ...row, items: order_items, timeline: [] }, margin: null } };
  },
  loadAdminOrderTimeline: async () => ({ status: 200, body: { ok: true, rows: [], events: [] } }),
  loadAdminOrderMpConfigLinks: async () => ({ status: 200, body: { ok: true, responses: [] } }),
}));

const { default: OrderDetailRoute } = await import("../page");

const snapshot = {
  result_id: RESULT,
  product_type: "pillow",
  assigned_size: "M",
  assigned_tier: "premium",
  assigned_length: null,
  filling_template_id: null,
  filling_template_name: "Type-12",
  preference_lines: [],
  addon_lines: [],
  build_lines: [],
  pricing: { goods: 580, services: 0, subtotal: 580 },
};

const items = [
  {
    id: PILLOWS,
    order_id: ORDER,
    kind: "goods",
    product_title: "Custom Mpillow M premium",
    variant_title: "M · premium tier",
    sku: "RESULT-M",
    quantity: 2,
    returned_quantity: 0,
    unit_price: 290,
    total_price: 580,
    customization_snapshot: snapshot,
  },
  {
    id: BOLSTER,
    order_id: ORDER,
    kind: "goods",
    product_title: "Mbolster",
    variant_title: "Standard",
    sku: "MB-STD",
    quantity: 1,
    returned_quantity: 0,
    unit_price: 120,
    total_price: 120,
    customization_snapshot: null,
  },
];

const order = (id: string, number: string, createdAt: string) => ({
  id,
  order_number: number,
  customer_id: GRACE,
  email: "grace.teo@example.test",
  status: "delivered",
  currency: "SGD",
  subtotal: 700,
  shipping_amount: 0,
  discount_amount: 0,
  tax_amount: 0,
  total: 700,
  points_spent: 0,
  shipping_address: { recipient: "Grace Teo", line1: "1 Sample Road", city: "Singapore", postal_code: "100001", country: "SG" },
  paid_at: createdAt,
  created_at: createdAt,
  updated_at: createdAt,
});

function seed(): FakeDb {
  return {
    orders: [
      { ...order(ORDER, "MP-30001", "2026-12-10T02:00:00.000Z"), order_items: items },
      ...[1, 2, 3, 4, 5, 6].map((n) => order(other(n), `MP-2900${n}`, `2026-11-0${n}T02:00:00.000Z`)),
      { ...order(other(9), "MP-99999", "2026-12-01T02:00:00.000Z"), customer_id: "00000000-0000-4000-8000-00000000c009" },
    ],
    order_items: items,
    customers: [{ id: GRACE, first_name: "Grace", last_name: "Teo", email: "grace.teo@example.test" }],
    customer_sleepers: [{ id: ETHAN, customer_id: GRACE, name: "Ethan", created_by: "customer", created_at: "2026-12-11T00:00:00.000Z" }],
    customer_purchase_lines: [
      { customer_id: GRACE, order_id: ORDER, order_item_id: PILLOWS, paid_at: "2026-12-10T02:00:00.000Z", product_type: "pillow", size: "M" },
      { customer_id: GRACE, order_id: ORDER, order_item_id: BOLSTER, paid_at: "2026-12-10T02:00:00.000Z", product_type: "bolster", size: null },
    ],
    order_item_sleepers: [
      { order_item_id: PILLOWS, unit: 1, sleeper_id: ETHAN, answered_by: "customer", removed_at: null },
      { order_item_id: PILLOWS, unit: 2, sleeper_id: null, answered_by: "customer", removed_at: null },
    ],
    mp_config_responses: [
      {
        id: RESULT,
        data: { pillowFor: "self", name: "Ethan Teo", shoulderLength: "41.91", neckToBack: "5.72", headToBack: "1.27", neckLength: "7.62" },
      },
    ],
    mp_config_response_photos: [
      {
        response_id: RESULT,
        view: "front",
        screening_status: "passed",
        screened_view: "front",
        taken_at: "2026-12-09T02:00:00.000Z",
        uploaded_at: "2026-12-09T02:01:00.000Z",
        updated_at: "2026-12-09T02:01:00.000Z",
      },
    ],
  };
}

let root: Root | null = null;
let host: HTMLElement;

beforeEach(() => {
  h.db = seed();
  h.reads = [];
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  vi.unstubAllGlobals();
});

async function openOrderPage(permissions: Permission[]) {
  h.permissions = permissions;
  const page = (await OrderDetailRoute({ params: Promise.resolve({ lang: "en-sg", id: ORDER }) })) as ReactElement<{
    initialData: { people?: { results: Record<string, unknown>[] } | null };
  }>;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(page));
  return page.props.initialData;
}

const tableRow = (title: string) => [...host.querySelectorAll("tr")].find((tr) => tr.textContent?.includes(title))!;
const unitLines = (el: Element) => [...el.querySelectorAll("li")].map((li) => li.textContent?.trim());

describe("Order page: who each pillow or bolster is for", () => {
  it("names each unit of a line for two people, and shows an unanswered unit as the buyer's", async () => {
    await openOrderPage(["orders"]);

    expect(unitLines(tableRow("Custom Mpillow M premium"))).toEqual(["1 of 2 · For Ethan", "2 of 2 · For Grace Teo"]);
    expect(unitLines(tableRow("Mbolster"))).toEqual(["For Grace Teo · not answered yet"]);
  });

  it("lists up to five of the customer's other orders, newest first, each linked, beside the Customer page link", async () => {
    await openOrderPage(["orders"]);

    const heading = [...host.querySelectorAll("div")].find((d) => d.textContent === "Other orders from this customer")!;
    const links = [...heading.parentElement!.querySelectorAll("a")];
    expect(links.map((a) => a.textContent?.match(/#MP-\d+/)?.[0])).toEqual(["#MP-29006", "#MP-29005", "#MP-29004", "#MP-29003", "#MP-29002"]);
    expect(links[0].getAttribute("href")).toMatch(new RegExp(`/settings/orders/${other(6)}$`));
    expect(host.querySelector(`a[href$="/settings/customers/${GRACE}"]`)?.textContent).toContain("View customer profile");
  });

  it("shows the Result's four measurements on its line", async () => {
    await openOrderPage(["orders"]);

    const text = host.textContent ?? "";
    for (const shown of ["Shoulder length41.91 cm", "Neck to back5.72 cm", "Head to back1.27 cm", "Neck length7.62 cm"]) {
      expect(text).toContain(shown);
    }
  });
});

describe("Order page: the Result's sizing photos are for Staff holding results", () => {
  it("never reads or links the photos for Staff without results", async () => {
    const data = await openOrderPage(["orders"]);

    expect(h.reads).not.toContain("mp_config_response_photos");
    expect(data.people?.results).toHaveLength(1);
    expect(data.people?.results[0]).not.toHaveProperty("photos");
    expect(host.textContent).not.toContain("Customer photos");
    expect(host.innerHTML).not.toContain("/sizing-photos/");
  });

  it("shows them on the line as thumbnails for Staff holding results", async () => {
    await openOrderPage(["orders", "results"]);

    expect(h.reads).toContain("mp_config_response_photos");
    expect(host.textContent).toContain("Customer photos");
    expect(host.querySelector(`a[href^="/api/results/${RESULT}/sizing-photos/front"]`)).not.toBeNull();
  });
});
