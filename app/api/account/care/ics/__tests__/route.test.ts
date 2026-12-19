import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { parseIcs } from "@/lib/account-home/__tests__/ics-parse";

const h = vi.hoisted(() => ({
  db: {} as Record<string, Record<string, unknown>[]>,
  session: null as string | null,
  read: [] as string[],
  failing: null as string | null,
}));

function failingQuery(): unknown {
  const q: unknown = new Proxy(() => q, {
    get: (_t, key) =>
      key === "then" ? (resolve: (v: unknown) => unknown) => resolve({ data: null, error: { message: "statement timeout" } }) : () => q,
  });
  return q;
}

vi.mock("@/lib/shop/customer-addresses", () => ({ getCurrentCustomerId: () => Promise.resolve(h.session) }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return {
    supabaseAdmin: () => {
      const db = fakeSupabaseAdmin(h.db as FakeDb);
      return { from: (table: string) => (h.read.push(table), table === h.failing ? failingQuery() : db.from(table)) };
    },
  };
});

const { GET } = await import("../route");

const ME = "aaaaaaaa-0000-4000-8000-000000000001";
const OTHER = "aaaaaaaa-0000-4000-8000-000000000002";

const get = (query = "") => GET(new Request(`http://localhost:3000/api/account/care/ics${query}`));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-18T04:00:00Z"));
  h.session = ME;
  h.read = [];
  h.failing = null;
  h.db = {
    customers: [
      { id: ME, wash_day: 7 },
      { id: OTHER, wash_day: 3 },
    ],
    customer_purchase_lines: [
      { customer_id: ME, product_type: "pillow", tier: "premium", order_id: "o-1", order_item_id: "i-1" },
      { customer_id: OTHER, product_type: "pillow", tier: "basic", order_id: "o-2", order_item_id: "i-2" },
    ],
    order_items: [
      { id: "i-1", quantity: 2, returned_quantity: 0 },
      { id: "i-2", quantity: 1, returned_quantity: 0 },
    ],
    orders: [
      { id: "o-1", delivered_at: "2026-11-20T04:00:00Z" },
      { id: "o-2", delivered_at: "2026-06-02T04:00:00Z" },
    ],
    care_ticks: [],
    points_ledger: [],
  };
});

afterEach(() => {
  vi.useRealTimers();
});

describe("GET /api/account/care/ics", () => {
  it("refuses a signed-out caller and reads nothing", async () => {
    h.session = null;
    const res = await get(`?customerId=${OTHER}`);
    expect(res.status).toBe(401);
    expect(res.headers.get("content-type")).not.toContain("text/calendar");
    expect(h.read).toEqual([]);
  });

  it("serves the signed-in Customer's own wash days, whatever id the request carries", async () => {
    const res = await get(`?customerId=${OTHER}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(res.headers.get("content-disposition")).toContain("mpillow-wash-days.ics");
    expect(res.headers.get("cache-control")).toContain("no-store");
    const cal = parseIcs(await res.text());
    expect(cal.children.map((e) => [e.props.get("UID"), e.props.get("DTSTART;VALUE=DATE"), e.props.get("RRULE")])).toEqual([
      [`care-sheets-${ME}@mpillow.com`, "20261122", "FREQ=WEEKLY;BYDAY=SU"],
      [`care-case-${ME}@mpillow.com`, "20261220", "FREQ=MONTHLY;BYDAY=3SU"],
      [`care-whole-${ME}@mpillow.com`, "20271121", "FREQ=YEARLY;BYMONTH=11;BYMONTHDAY=20,21,22,23,24,25,26;BYDAY=SU"],
    ]);
    expect(cal.children[0]!.props.get("DESCRIPTION")).toContain("http://localhost:3000/en-sg/account");
  });

  it("serves an empty calendar to a Customer with no pillow", async () => {
    h.db.customer_purchase_lines = h.db.customer_purchase_lines!.filter((l) => l.customer_id !== ME);
    const res = await get();
    expect(res.status).toBe(200);
    expect(parseIcs(await res.text()).children).toEqual([]);
  });

  it("says so and serves no file when the read fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.failing = "orders";
    const res = await get();
    expect(res.status).toBe(500);
    expect(res.headers.get("content-type")).not.toContain("text/calendar");
  });
});
