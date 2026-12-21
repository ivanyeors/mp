// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { stageRows } from "@/lib/results/queue-counts";
import { rowBucket, rowStatus, type QueueRowFacts } from "@/lib/results/queue-row";
import type { StageableRow } from "@/lib/results/queue-counts";

import "@/components/block-editor/__tests__/dom";

type Row = Record<string, unknown>;

const NOW = new Date("2026-12-18T06:00:00.000Z");
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();

const GRACE = "00000000-0000-4000-8000-00000003c001";
const OTHER = "00000000-0000-4000-8000-00000003c002";
const ETHAN = "00000000-0000-4000-8000-00000003c011";
const WAITING = "00000000-0000-4000-8000-00000003c101";
const BY_EMAIL = "00000000-0000-4000-8000-00000003c102";
const FILED = "00000000-0000-4000-8000-00000003c103";
const ETHANS_DROPPED = "00000000-0000-4000-8000-00000003c104";
const PAID = "00000000-0000-4000-8000-00000003c105";
const NOT_HERS = "00000000-0000-4000-8000-00000003c106";
const HER_EMAIL_OTHER_ACCOUNT = "00000000-0000-4000-8000-00000003c107";
const ORDER_1 = "00000000-0000-4000-8000-00000003c201";
const ORDER_2 = "00000000-0000-4000-8000-00000003c202";
const OTHERS_ORDER = "00000000-0000-4000-8000-00000003c203";
const LINE = "00000000-0000-4000-8000-00000003c301";

const h = vi.hoisted(() => ({
  permissions: [] as string[],
  db: {} as Record<string, Record<string, unknown>[]>,
  reads: [] as { table: string; columns: string }[],
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "00000000-0000-4000-8000-00000003c001" }),
  usePathname: () => "/en-sg/settings/customers/00000000-0000-4000-8000-00000003c001",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));
vi.mock("next/image", () => ({ default: (p: { src: string }) => <span data-image={p.src} /> }));
vi.mock("@/components/ui/dropdown-menu", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/ui/dropdown-menu")>()),
  DropdownMenu: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  DropdownMenuContent: ({ children }: { children: ReactNode }) => <div data-row-menu>{children}</div>,
  DropdownMenuItem: ({ children }: { children: ReactNode }) => <button type="button" data-menu-item>{children}</button>,
  DropdownMenuLabel: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/lib/auth/admin", () => ({
  requireAdminPage: async () => ({ permissions: new Set(h.permissions), userId: "u1", grantsAll: false }),
}));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return {
    supabaseAdmin: () => {
      const admin = fakeSupabaseAdmin(h.db as FakeDb);
      return {
        from: (table: string) => {
          const query = admin.from(table);
          const select = query.select;
          query.select = (columns?: string, opts?: { head?: boolean }) => {
            h.reads.push({ table, columns: columns ?? "*" });
            return select(columns, opts);
          };
          return query;
        },
        rpc: async () => ({ data: null, error: { message: "no rpc in this test" } }),
      };
    },
  };
});
vi.mock("@/lib/ecommerce/admin/customers", () => ({
  getAdminCustomer: async () => ({ ok: true, row: h.db.customers.find((c) => c.id === GRACE) }),
  getAdminCustomerLifecycle: async () => null,
}));
vi.mock("@/lib/crm/customer-entry", () => ({ readCustomerEntry: async () => null }));

const { default: CustomerDetailPage } = await import("../page");

const result = (id: string, over: Row): Row => ({
  id,
  data: {},
  is_final: true,
  measured_by_type: "by_user",
  measured_by_staff_id: null,
  source: "online_purchase",
  location_id: null,
  order_id: null,
  status: null,
  product_type: "pillow",
  paired_build_id: null,
  suggested_size: "M",
  suggested_tier: "premium",
  suggested_length: null,
  assigned_size: null,
  assigned_tier: null,
  assigned_length: null,
  customer_id: GRACE,
  customer_email: "grace@example.test",
  payment_intent_id: null,
  authorized_amount: null,
  topup_paid_at: null,
  payment_reminder_count: 0,
  payment_reminder_last_at: null,
  last_day_reminder_at: null,
  assigned_at: null,
  card_authorized_at: null,
  archived_at: null,
  final_amount: null,
  currency: "SGD",
  ...over,
});

const order = (id: string, number: string, days: number, over: Row = {}): Row => ({
  id,
  order_number: number,
  customer_id: GRACE,
  email: "grace@example.test",
  status: "delivered",
  total: 700,
  currency: "SGD",
  paid_at: ago(days),
  delivered_at: ago(days - 1),
  needs_attention: false,
  created_at: ago(days),
  ...over,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  h.reads = [];
  h.permissions = ["customers", "results", "customers-edit", "customer-fittings", "orders"];
  h.db = {
    customers: [
      {
        id: GRACE,
        email: "grace@example.test",
        first_name: "Grace",
        last_name: "Teo",
        phone: "9123 0101",
        tags: [],
        marketing_email: "subscribed",
        total_orders: 2,
        total_spent: 990,
        created_at: ago(200),
        updated_at: ago(1),
      },
    ],
    customer_sleepers: [{ id: ETHAN, customer_id: GRACE, name: "Ethan", created_by: "customer", created_at: ago(30) }],
    mp_config_responses: [
      result(WAITING, {
        status: "assigned",
        assigned_at: ago(2),
        assigned_size: "M",
        assigned_tier: "premium",
        data: { name: "Grace Teo" },
        created_at: ago(3),
        updated_at: ago(2),
      }),
      result(BY_EMAIL, {
        customer_id: null,
        customer_email: "  Grace@Example.TEST ",
        source: null,
        data: { name: "Grace" },
        created_at: ago(9),
        updated_at: ago(9),
      }),
      result(FILED, { source: null, archived_at: ago(1), created_at: ago(40), updated_at: ago(1) }),
      result(ETHANS_DROPPED, {
        source: null,
        is_final: false,
        data: { name: "Ethan", pillowFor: "other", sleeperId: ETHAN, pillowForBy: "staff" },
        created_at: ago(1),
        updated_at: ago(1),
      }),
      result(PAID, {
        status: "captured",
        payment_intent_id: "pi_1",
        order_id: ORDER_1,
        data: { name: "Grace Teo", pillowFor: "self" },
        created_at: ago(31),
        updated_at: ago(30),
      }),
      result(NOT_HERS, { customer_id: OTHER, customer_email: "someone@example.test", created_at: ago(1), updated_at: ago(1) }),
      result(HER_EMAIL_OTHER_ACCOUNT, { customer_id: OTHER, created_at: ago(1), updated_at: ago(1) }),
    ],
    mp_config_response_photos: [
      {
        response_id: ETHANS_DROPPED,
        view: "front",
        screening_status: "passed",
        screened_view: "front",
        taken_at: ago(1),
        uploaded_at: ago(1),
        updated_at: "2026-12-17T06:00:00.000Z",
      },
    ],
    orders: [
      order(ORDER_1, "MP-1", 30),
      order(ORDER_2, "MP-2", 4, { status: "pending", total: 290, paid_at: null, delivered_at: null }),
      order(OTHERS_ORDER, "MP-3", 2, { customer_id: OTHER }),
    ],
    order_items: [
      {
        id: LINE,
        order_id: ORDER_1,
        kind: "goods",
        quantity: 1,
        returned_quantity: 0,
        product_title: "Custom Mpillow M premium",
        variant_title: "M · premium tier",
        customization_snapshot: { result_id: PAID, product_type: "pillow", assigned_size: "M", assigned_tier: "premium" },
        product_variants: null,
        created_at: ago(30),
      },
    ],
    order_item_sleepers: [{ order_item_id: LINE, unit: 1, sleeper_id: ETHAN, answered_by: "customer", removed_at: null }],
    customer_purchase_lines: [{ customer_id: GRACE, order_id: ORDER_1, order_item_id: LINE, paid_at: ago(30), product_type: "pillow", size: "M" }],
  };
});

afterEach(() => {
  vi.useRealTimers();
});

async function renderPage(): Promise<HTMLElement> {
  const element = await CustomerDetailPage({
    params: Promise.resolve({ lang: "en-sg", id: GRACE }),
    searchParams: Promise.resolve({ tab: "pillow" }),
  });
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(element);
  return host;
}

const resultsUnder = (host: HTMLElement, person: string) =>
  [...host.querySelectorAll(`[data-person="${person}"] [data-result]`)].map((r) => r.getAttribute("data-result"));

const tabsOf = (host: HTMLElement, id: string) =>
  [...host.querySelectorAll(`[data-result="${id}"] [data-tab]`)].map((t) => [t.getAttribute("data-tab"), t.textContent]);

const statusOf = (host: HTMLElement, id: string) => host.querySelector(`[data-status="${id}"] p`)?.textContent;

const tables = () => h.reads.map((r) => r.table);

const resultReads = () => h.reads.filter((r) => r.table === "mp_config_responses").map((r) => r.columns);

function queueSays(id: string) {
  const row = h.db.mp_config_responses.find((r) => r.id === id)! as StageableRow & QueueRowFacts;
  const orderRow = row.order_id ? h.db.orders.find((o) => o.id === row.order_id) : null;
  const facts = {
    ...row,
    order: orderRow
      ? {
          status: orderRow.status as string,
          paid_at: orderRow.paid_at as string,
          delivered_at: orderRow.delivered_at as string,
          order_number: orderRow.order_number as string,
          needs_attention: false,
        }
      : null,
  };
  const [staged] = stageRows([facts], NOW);
  const input = { ...facts, stage: staged!.stage, stuckReason: staged!.stuckReason };
  return { bucket: rowBucket(input, NOW), text: rowStatus(input, NOW).text };
}

describe("the Customer page shows each person's Results with the status Results gives them", () => {
  it("puts each Result under its person, the holder first, with its queue status, and leaves out other accounts' Results", async () => {
    const host = await renderPage();

    expect([...host.querySelectorAll("[data-person]")].map((c) => c.getAttribute("data-person"))).toEqual(["holder", ETHAN]);
    expect(resultsUnder(host, "holder")).toEqual([WAITING, BY_EMAIL, FILED]);
    expect(resultsUnder(host, ETHAN)).toEqual([ETHANS_DROPPED, PAID]);
    expect(host.querySelector(`[data-result="${NOT_HERS}"]`)).toBeNull();
    expect(host.querySelector(`[data-result="${HER_EMAIL_OTHER_ACCOUNT}"]`)).toBeNull();

    expect(queueSays(WAITING).bucket).toBe("waiting");
    expect(tabsOf(host, WAITING)).toEqual([["waiting", "Waiting on customer"]]);
    expect(statusOf(host, WAITING)).toBe(queueSays(WAITING).text);

    expect(queueSays(ETHANS_DROPPED).bucket).toBe("dropped");
    expect(tabsOf(host, ETHANS_DROPPED)).toEqual([["dropped", "Dropped"]]);
    expect(statusOf(host, ETHANS_DROPPED)).toBe(queueSays(ETHANS_DROPPED).text);

    expect(queueSays(PAID).bucket).toBe("done");
    expect(tabsOf(host, PAID)).toEqual([["done", "Done"]]);
    expect(statusOf(host, PAID)).toBe(queueSays(PAID).text);
    expect(statusOf(host, PAID)).toBe("Order MP-1 · Delivered");

    expect(queueSays(FILED).bucket).toBe("dropped");
    expect(tabsOf(host, FILED)).toEqual([["archived", "Archived"]]);
  });

  it("files a Result for someone not yet on the account apart, saying who it names", async () => {
    const GRANDMA = "00000000-0000-4000-8000-00000003c108";
    h.db.mp_config_responses.push(
      result(GRANDMA, { data: { name: "Grandma", pillowFor: "other" }, source: null, created_at: ago(2), updated_at: ago(2) }),
    );
    const host = await renderPage();
    expect(resultsUnder(host, "someone-else")).toEqual([GRANDMA]);
    expect(host.querySelector(`[data-result="${GRANDMA}"]`)!.textContent).toContain("For Grandma, not on this account yet");
    expect(resultsUnder(host, "holder")).not.toContain(GRANDMA);
  });

  it("shows the build and the sizing photos of a Result, served by the Staff photo route", async () => {
    const host = await renderPage();
    expect(host.querySelector(`[data-result="${WAITING}"]`)!.textContent).toContain("M · premium tier");
    expect([...host.querySelectorAll(`[data-result="${ETHANS_DROPPED}"] [data-image]`)].map((i) => i.getAttribute("data-image"))).toEqual([
      `/api/results/${ETHANS_DROPPED}/sizing-photos/front?v=2026-12-17T06%3A00%3A00.000Z`,
    ]);
    expect(host.querySelectorAll(`[data-result="${WAITING}"] [data-image]`)).toHaveLength(0);
  });

  it("lists the account's Orders newest first with number, date, status, total and who each pillow is for", async () => {
    const host = await renderPage();
    const orders = [...host.querySelectorAll("[data-order]")];
    expect(orders.map((o) => o.getAttribute("data-order"))).toEqual([ORDER_2, ORDER_1]);
    const first = orders[1]!.textContent!;
    for (const part of ["#MP-1", "18 Nov 2026", "Delivered", "700.00", "Mpillow · For Ethan"]) expect(first, part).toContain(part);
    expect(orders[0]!.textContent).toContain("#MP-2");
    expect(orders[0]!.textContent).toContain("290.00");
  });

  it("without results, never reads the Results or their photos, and still shows the people and the Orders", async () => {
    h.permissions = ["customers", "customers-edit", "customer-fittings", "orders"];
    const host = await renderPage();

    expect(tables()).not.toContain("mp_config_response_photos");
    expect(resultReads().filter((columns) => columns.includes("status"))).toEqual([]);
    expect(host.querySelectorAll("[data-result]")).toHaveLength(0);
    expect(host.querySelectorAll("[data-image]")).toHaveLength(0);

    expect([...host.querySelectorAll("[data-person]")].map((c) => c.getAttribute("data-person"))).toEqual(["holder", ETHAN]);
    expect([...host.querySelectorAll("[data-order]")].map((o) => o.getAttribute("data-order"))).toEqual([ORDER_2, ORDER_1]);
    expect(host.querySelector(`[data-order="${ORDER_1}"]`)!.textContent).toContain("Mpillow · For Ethan");
  });

  it("opens the account's Orders with Orders alone, and offers Create order only with Orders Edit", async () => {
    const viewOnly = await renderPage();
    expect(viewOnly.querySelector(`[data-order="${ORDER_1}"] a`)?.getAttribute("href")).toContain(`/settings/orders/${ORDER_1}`);
    expect(viewOnly.textContent).not.toContain("Create order");

    h.permissions = [...h.permissions, "orders-edit"];
    expect((await renderPage()).textContent).toContain("Create order");
  });

  it("with results, reads the account's Results and their photos", async () => {
    await renderPage();
    expect(resultReads().filter((columns) => columns.includes("status")).length).toBeGreaterThan(0);
    expect(tables()).toContain("mp_config_response_photos");
  });
});

describe("the Customer page offers Result writes only with Results Edit", () => {
  const menuOf = (host: HTMLElement, id: string) =>
    [...host.querySelectorAll(`[data-result="${id}"] [data-row-menu] [data-menu-item]`)].map((b) => b.textContent!.trim());

  it("gives Results View with Customers Edit no Result actions, and Results Edit request payment and archive", async () => {
    h.permissions = ["customers", "customers-edit", "results"];
    const view = await renderPage();
    expect(resultsUnder(view, "holder")).toEqual([WAITING, BY_EMAIL, FILED]);
    expect(view.querySelectorAll('[aria-label="Result actions"]')).toHaveLength(0);
    for (const write of ["Request payment", "Archive result", "Unarchive result", "Change who it's for", "Unlink customer"]) {
      expect(view.textContent, write).not.toContain(write);
    }

    h.permissions = [...h.permissions, "results-edit"];
    const edit = await renderPage();
    expect(menuOf(edit, WAITING)).toEqual(["Request payment", "Archive result"]);
    expect(menuOf(edit, FILED)).toEqual(["Request payment", "Unarchive result"]);
  });

  it("offers to move a dropped Result to someone else only with Results Edit, and keeps pillow-for on its order line with Customer fittings", async () => {
    const view = await renderPage();
    expect(menuOf(view, ETHANS_DROPPED)).toEqual([]);
    expect(menuOf(view, PAID)).toEqual(["Change who it's for…"]);

    h.permissions = [...h.permissions, "results-edit"];
    const edit = await renderPage();
    expect(menuOf(edit, ETHANS_DROPPED)).toEqual(["Request payment", "Archive result", "Change who it's for…"]);
  });
});

describe("the Customer page journey shows a paid order's invoice with Orders, and sends it only with Orders Edit", () => {
  const paid = {
    id: `order.paid:${ORDER_1}`,
    at: ago(30),
    kind: "order.paid",
    ref: { type: "order", id: ORDER_1, href: `/settings/orders/${ORDER_1}` },
    summary: "Order #MP-1 paid",
    group: "orders",
  };

  async function mountJourney(): Promise<HTMLElement> {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        String(url).includes("/timeline")
          ? Promise.resolve({
              ok: true,
              status: 200,
              json: async () => ({ ok: true, entries: [paid], next: null, groups: [{ key: "orders", label: "Orders" }], unavailable: [] }),
            })
          : new Promise(() => {}),
      ),
    );
    const element = await CustomerDetailPage({
      params: Promise.resolve({ lang: "en-sg", id: GRACE }),
      searchParams: Promise.resolve({ tab: "journey" }),
    });
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(element));
    const shown = host.cloneNode(true) as HTMLElement;
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
    return shown;
  }

  const invoiceButtons = (host: HTMLElement) =>
    [...host.querySelectorAll("button, a")].map((b) => b.textContent!.trim()).filter((t) => t.endsWith("invoice"));

  it("gives Orders View the invoice to read and no Send invoice, Orders Edit both, and no Orders neither", async () => {
    h.permissions = ["customers", "orders"];
    const view = await mountJourney();
    expect(view.textContent).toContain("Order #MP-1 paid");
    expect(invoiceButtons(view)).toEqual(["View invoice"]);
    expect(view.querySelector(`a[href="/api/shop/orders/${ORDER_1}/invoice"]`)).not.toBeNull();

    h.permissions = ["customers", "orders", "orders-edit"];
    expect(invoiceButtons(await mountJourney())).toEqual(["Send invoice", "View invoice"]);

    h.permissions = ["customers"];
    const none = await mountJourney();
    expect(none.textContent).toContain("Order #MP-1 paid");
    expect(invoiceButtons(none)).toEqual([]);
  });
});
