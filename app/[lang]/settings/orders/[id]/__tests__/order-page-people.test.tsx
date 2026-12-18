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
const UNPAID = "00000000-0000-4000-8000-00000000c111";
const REFUNDED = "00000000-0000-4000-8000-00000000c112";
const GUEST = "00000000-0000-4000-8000-00000000c113";
const PILLOWS = "00000000-0000-4000-8000-00000000c201";
const BOLSTER = "00000000-0000-4000-8000-00000000c202";
const RESULT = "00000000-0000-4000-8000-00000000c301";
const UNPAID_RESULT = "00000000-0000-4000-8000-00000000c302";
const other = (n: number) => `00000000-0000-4000-8000-00000000c1${String(n).padStart(2, "0")}`;

const h = vi.hoisted(() => ({
  permissions: [] as string[],
  db: {} as Record<string, Record<string, unknown>[]>,
  reads: [] as string[],
  failing: null as string | null,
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
  const failed = { data: null, error: { message: "read failed" } };
  const failing: object = new Proxy(
    {},
    {
      get: (_t, prop) =>
        prop === "then"
          ? (resolve: (v: unknown) => unknown) => Promise.resolve(failed).then(resolve)
          : prop === "maybeSingle" || prop === "single"
            ? () => Promise.resolve(failed)
            : () => failing,
    },
  );
  return {
    supabaseAdmin: () => {
      const admin = fake(h.db as FakeDb);
      return {
        from: (table: string) => {
          h.reads.push(table);
          return table === h.failing ? failing : admin.from(table);
        },
      };
    },
  };
});
vi.mock("@/lib/points/order", () => ({ readOrderPoints: async () => null }));
vi.mock("@/lib/staff-orders/link", () => ({ loadPayLinkRow: async () => null }));
vi.mock("@/lib/ecommerce/admin/order-detail", () => ({
  loadAdminOrderDetail: async (id: string) => {
    const row = h.db.orders.find((o) => o.id === id)!;
    const items = h.db.order_items.filter((i) => i.order_id === id);
    return { status: 200, body: { ok: true, row: { ...row, items, timeline: [] }, margin: null } };
  },
  loadAdminOrderTimeline: async () => ({ status: 200, body: { ok: true, rows: [], events: [] } }),
  loadAdminOrderMpConfigLinks: async () => ({ status: 200, body: { ok: true, responses: [] } }),
}));

const { default: OrderDetailRoute } = await import("../page");

const snapshot = (resultId: string, size: string) => ({
  result_id: resultId,
  product_type: "pillow",
  assigned_size: size,
  assigned_tier: "premium",
  assigned_length: null,
  filling_template_id: null,
  filling_template_name: "Type-12",
  preference_lines: [],
  addon_lines: [],
  build_lines: [],
  pricing: { goods: 290, services: 0, subtotal: 290 },
});

const line = (id: string, orderId: string, title: string, quantity: number, more: Record<string, unknown>) => ({
  id,
  order_id: orderId,
  kind: "goods",
  product_title: title,
  variant_title: null,
  sku: null,
  quantity,
  returned_quantity: 0,
  unit_price: 290,
  total_price: 290 * quantity,
  customization_snapshot: null,
  product_variants: null,
  ...more,
});

const order = (id: string, number: string, createdAt: string, more: Record<string, unknown> = {}) => ({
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
  ...more,
});

const STOCK_PILLOW = { pillow_product_id: 7, products: { product_type: "pillow" } };
const STOCK_BOLSTER = { option1: "Medium", products: { product_type: "bolster" } };

function seed(): FakeDb {
  return {
    orders: [
      order(ORDER, "MP-30001", "2026-12-10T02:00:00.000Z"),
      ...[1, 2, 3, 4, 5, 6].map((n) => order(other(n), `MP-2900${n}`, `2026-11-0${n}T02:00:00.000Z`)),
      order(other(9), "MP-99999", "2026-12-01T02:00:00.000Z", { customer_id: "00000000-0000-4000-8000-00000000c009" }),
      order(UNPAID, "MP-30002", "2026-12-12T02:00:00.000Z", { status: "pending", paid_at: null }),
      order(REFUNDED, "MP-30003", "2026-12-08T02:00:00.000Z", { status: "refunded" }),
      order(GUEST, "MP-30004", "2026-12-09T02:00:00.000Z", {
        customer_id: null,
        email: "mei.tan@example.test",
        shipping_address: { recipient: "Mei Tan", line1: "2 Sample Road", city: "Singapore", postal_code: "100002", country: "SG" },
      }),
    ],
    order_items: [
      line(PILLOWS, ORDER, "Custom Mpillow M premium", 2, { customization_snapshot: snapshot(RESULT, "M") }),
      line(BOLSTER, ORDER, "Mbolster", 1, { product_variants: STOCK_BOLSTER }),
      line("00000000-0000-4000-8000-00000000c211", UNPAID, "Custom Mpillow S premium", 1, { customization_snapshot: snapshot(UNPAID_RESULT, "S") }),
      line("00000000-0000-4000-8000-00000000c212", REFUNDED, "Mpillow Basic", 1, { returned_quantity: 1, product_variants: STOCK_PILLOW }),
      line("00000000-0000-4000-8000-00000000c213", GUEST, "Mbolster", 1, { product_variants: STOCK_BOLSTER }),
    ],
    customers: [{ id: GRACE, first_name: "Grace", last_name: "Teo", email: "grace.teo@example.test" }],
    customer_sleepers: [{ id: ETHAN, customer_id: GRACE, name: "Ethan", created_by: "customer", created_at: "2026-12-11T00:00:00.000Z" }],
    customer_purchase_lines: [
      { customer_id: GRACE, order_id: ORDER, order_item_id: PILLOWS, paid_at: "2026-12-10T02:00:00.000Z", product_type: "pillow", size: "M" },
      { customer_id: GRACE, order_id: ORDER, order_item_id: BOLSTER, paid_at: "2026-12-10T02:00:00.000Z", product_type: "bolster", size: null },
    ],
    order_item_sleepers: [
      { order_item_id: PILLOWS, unit: 1, sleeper_id: ETHAN, answered_by: "customer", removed_at: null },
      { order_item_id: PILLOWS, unit: 2, sleeper_id: null, answered_by: "customer", removed_at: null },
      { order_item_id: "00000000-0000-4000-8000-00000000c212", unit: 1, sleeper_id: ETHAN, answered_by: "staff", removed_at: null },
    ],
    mp_config_responses: [
      {
        id: RESULT,
        data: { pillowFor: "self", name: "Ethan Teo", shoulderLength: "41.91", neckToBack: "5.72", headToBack: "1.27", neckLength: "7.62" },
      },
      { id: UNPAID_RESULT, data: { name: "Grace Teo", shoulderLength: "38.1" } },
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
  h.failing = null;
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  vi.unstubAllGlobals();
});

async function openOrderPage(permissions: Permission[], id = ORDER) {
  h.permissions = permissions;
  const page = (await OrderDetailRoute({ params: Promise.resolve({ lang: "en-sg", id }) })) as ReactElement<{
    initialData: { people?: { results: Record<string, unknown>[] | null } | null };
  }>;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(page));
  return page.props.initialData;
}

const tableRow = (title: string) => [...host.querySelectorAll("tr")].find((tr) => tr.textContent?.includes(title))!;
const unitLines = (el: Element) => [...el.querySelectorAll("li")].map((li) => li.textContent?.trim());
const otherOrderNumbers = () => {
  const heading = [...host.querySelectorAll("div")].find((d) => d.textContent === "Other orders from this customer")!;
  return [...heading.parentElement!.querySelectorAll("a")].map((a) => a.textContent?.match(/#MP-\d+/)?.[0]);
};
const alerts = () => [...host.querySelectorAll("[role=alert]")].map((a) => a.textContent?.trim());

describe("Order page: who each pillow or bolster is for", () => {
  it("names each unit of a line for two people, and shows an unanswered unit as the buyer's", async () => {
    await openOrderPage(["orders"]);

    expect(unitLines(tableRow("Custom Mpillow M premium"))).toEqual(["1 of 2 · For Ethan", "2 of 2 · For Grace Teo"]);
    expect(unitLines(tableRow("Mbolster"))).toEqual(["For Grace Teo · not answered yet"]);
  });

  it("names the unit of an unpaid Order, waiting on its payment, as the buyer's", async () => {
    await openOrderPage(["orders"], UNPAID);

    expect(unitLines(tableRow("Custom Mpillow S premium"))).toEqual(["For Grace Teo · not answered yet"]);
  });

  it("keeps the name answered on a refunded Order, even with its unit returned", async () => {
    await openOrderPage(["orders"], REFUNDED);

    expect(unitLines(tableRow("Mpillow Basic"))).toEqual(["For Ethan"]);
  });

  it("names a guest Order's unit for the recipient on the Order", async () => {
    await openOrderPage(["orders"], GUEST);

    expect(unitLines(tableRow("Mbolster"))).toEqual(["For Mei Tan · not answered yet"]);
  });

  it("lists up to five of the customer's other orders, newest first, each linked, beside the Customer page link", async () => {
    await openOrderPage(["orders"]);

    expect(otherOrderNumbers()).toEqual(["#MP-30002", "#MP-30003", "#MP-29006", "#MP-29005", "#MP-29004"]);
    const first = host.querySelector(`a[href$="/settings/orders/${UNPAID}"]`);
    expect(first?.textContent).toContain("#MP-30002");
    expect(host.querySelector(`a[href$="/settings/customers/${GRACE}"]`)?.textContent).toContain("View customer profile");
  });

  it("shows the Result's four measurements on its line, labelled with the Result's own person", async () => {
    await openOrderPage(["orders"]);

    const text = host.textContent ?? "";
    expect(text).toContain("Measurements · Ethan Teo");
    for (const shown of ["Shoulder length41.91 cm", "Neck to back5.72 cm", "Head to back1.27 cm", "Neck length7.62 cm"]) {
      expect(text).toContain(shown);
    }
  });
});

describe("Order page: one failed read leaves the rest showing", () => {
  it("says who each unit is for couldn't be loaded, and still shows the measurements and other orders", async () => {
    h.failing = "order_item_sleepers";
    await openOrderPage(["orders"]);

    expect(alerts()).toContain("Who each pillow or bolster is for couldn't be loaded. Reload the page to try again.");
    expect(unitLines(tableRow("Custom Mpillow M premium"))).toEqual([]);
    expect(host.textContent).toContain("Shoulder length41.91 cm");
    expect(otherOrderNumbers()).toHaveLength(5);
  });

  it("says the other orders couldn't be loaded, and still names each unit", async () => {
    h.failing = "orders";
    await openOrderPage(["orders"]);

    expect(alerts()).toContain("They couldn't be loaded. Reload the page to try again.");
    expect(unitLines(tableRow("Custom Mpillow M premium"))).toEqual(["1 of 2 · For Ethan", "2 of 2 · For Grace Teo"]);
    expect(host.textContent).toContain("Shoulder length41.91 cm");
  });
});

describe("Order page: the Result's sizing photos are for Staff holding results", () => {
  it("never reads or links the photos for Staff without results", async () => {
    const data = await openOrderPage(["orders"]);

    expect(h.reads).not.toContain("mp_config_response_photos");
    expect(data.people?.results).toHaveLength(1);
    expect(data.people?.results?.[0]).not.toHaveProperty("photos");
    expect(host.textContent).not.toContain("Customer photos");
    expect(host.innerHTML).not.toContain("/sizing-photos/");
  });

  it("shows them on the line as thumbnails, labelled with the Result's own person, for Staff holding results", async () => {
    await openOrderPage(["orders", "results"]);

    expect(h.reads).toContain("mp_config_response_photos");
    expect(host.textContent).toContain("Customer photos · Ethan Teo");
    expect(host.querySelector(`a[href^="/api/results/${RESULT}/sizing-photos/front"]`)).not.toBeNull();
  });
});
