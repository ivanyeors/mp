import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

type Call = { fn: string; args: Record<string, unknown> };

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  sessionCustomerId: null as string | null,
  calls: [] as { fn: string; args: Record<string, unknown> }[],
  failMonth: false,
  sameRound: false,
  failTicksReload: false,
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/shop/customer-addresses", () => ({ getCurrentCustomerId: () => Promise.resolve(h.sessionCustomerId) }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return {
    supabaseAdmin: () => ({
      ...fakeSupabaseAdmin(h.db),
      rpc: (fn: string, args: Record<string, unknown>) => {
        h.calls.push({ fn, args });
        if (fn === "record_care_tick") {
          const exists = h.db.care_ticks!.some(
            (t) => t.customer_id === args.p_customer_id && t.task === args.p_task && t.due_on === args.p_due_on,
          );
          if (exists || h.sameRound) return Promise.resolve({ data: 0, error: null });
          h.db.care_ticks!.push({ customer_id: args.p_customer_id, task: args.p_task, due_on: args.p_due_on, pillows: args.p_pillows });
          return Promise.resolve({ data: Number(args.p_pillows), error: null });
        }
        if (fn === "grant_care_month")
          return Promise.resolve(h.failMonth ? { data: null, error: { code: "57014", message: "timeout" } } : { data: 5, error: null });
        if (fn === "log_sleep_night") {
          h.db.sleep_nights!.push({ customer_id: args.p_customer_id, night: args.p_night, bedtime: args.p_bedtime, woke_at: args.p_woke_at });
          return Promise.resolve({ data: 1, error: null });
        }
        return Promise.resolve({ data: null, error: { code: "42883", message: `rpc ${fn} is not faked` } });
      },
    }),
  };
});

vi.mock("@/lib/care/server", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/care/server")>();
  return {
    ...real,
    loadCareTicks: (...args: Parameters<typeof real.loadCareTicks>) =>
      h.failTicksReload && h.calls.some((c) => c.fn === "record_care_tick")
        ? Promise.reject(new Error("statement timeout"))
        : real.loadCareTicks(...args),
  };
});

const actions = await import("../activity-actions");
const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
const { loadCareState } = await import("@/lib/care/server");
const { findWash } = await import("@/lib/care/schedule");
const { markWashDone, setWashDay, logSleep, deleteSleepLog, claimGoogleReview } = actions;

const ME = "aaaaaaaa-0000-4000-8000-000000000001";
const OTHER = "aaaaaaaa-0000-4000-8000-000000000002";
const PREMIUM = "bbbbbbbb-0000-4000-8000-000000000001";

const sentWithId = <A extends unknown[], R>(fn: (...a: A) => R) => fn as unknown as (...a: [...A, string]) => R;

function at(iso: string) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(iso));
}

const rpcCalls = (fn: string): Call[] => h.calls.filter((c) => c.fn === fn);

beforeEach(() => {
  h.sessionCustomerId = ME;
  h.calls = [];
  h.failMonth = false;
  h.sameRound = false;
  h.failTicksReload = false;
  h.db = {
    customers: [
      { id: ME, wash_day: 5 },
      { id: OTHER, wash_day: 5 },
    ],
    customer_purchase_lines: [
      { customer_id: ME, product_type: "pillow", tier: "premium", order_id: "o-1", order_item_id: "i-1", paid_at: "2026-11-14T04:00:00Z" },
      { customer_id: OTHER, product_type: "pillow", tier: "premium", order_id: "o-2", order_item_id: "i-2", paid_at: "2026-11-14T04:00:00Z" },
    ],
    order_items: [
      { id: "i-1", quantity: 2, returned_quantity: 0 },
      { id: "i-2", quantity: 5, returned_quantity: 0 },
    ],
    orders: [
      { id: "o-1", customer_id: ME, delivered_at: "2026-11-20T04:00:00Z" },
      { id: "o-2", customer_id: OTHER, delivered_at: "2026-11-20T04:00:00Z" },
    ],
    care_ticks: [{ customer_id: ME, task: "sheets", due_on: "2026-12-04", pillows: 2 }],
    points_ledger: [{ customer_id: ME, kind: "care_done", activity_key: "sheets:2026-12-04", points: 2 }],
    sleep_nights: [
      { customer_id: ME, night: "2026-12-16", bedtime: "23:00:00", woke_at: "07:00:00" },
      { customer_id: OTHER, night: "2026-12-16", bedtime: "22:00:00", woke_at: "06:00:00" },
    ],
    products: [{ id: PREMIUM, slug: "mpillow-premium" }],
    product_reviews: [{ id: "r-me", customer_id: ME, product_id: PREMIUM, status: "pending", rating: 4, created_at: "2026-12-16T02:00:00.000Z" }],
    google_review_claims: [],
  };
  at("2026-12-18T04:00:00Z");
});

afterEach(() => {
  vi.useRealTimers();
});

describe("every activity action", () => {
  it("refuses a signed-out caller and writes nothing", async () => {
    h.sessionCustomerId = null;
    const before = JSON.stringify(h.db);
    const results = [
      await markWashDone("sheets", "2026-12-18"),
      await setWashDay(7, []),
      await logSleep("2026-12-17", "23:00", "07:00", "just_right"),
      await deleteSleepLog(),
      await claimGoogleReview(),
    ];
    for (const r of results) expect(r).toEqual({ ok: false, error: "Please sign in again." });
    expect(h.calls).toEqual([]);
    expect(JSON.stringify(h.db)).toBe(before);
  });

  it("acts for the signed-in Customer whatever customer id is sent", async () => {
    expect(await sentWithId(markWashDone)("sheets", "2026-12-18", OTHER)).toEqual({ ok: true, points: 2, monthPoints: 0 });
    expect(rpcCalls("record_care_tick")[0].args).toEqual({ p_customer_id: ME, p_task: "sheets", p_due_on: "2026-12-18", p_pillows: 2 });

    expect(await sentWithId(setWashDay)(7, [], OTHER)).toEqual({ ok: true });
    expect(h.db.customers!.map((c) => [c.id, c.wash_day])).toEqual([
      [ME, 7],
      [OTHER, 5],
    ]);

    expect(await sentWithId(logSleep)("2026-12-17", "23:30", "07:15", "too_high", OTHER)).toEqual({ ok: true, points: 1 });
    expect(rpcCalls("log_sleep_night")[0].args).toEqual({
      p_customer_id: ME,
      p_night: "2026-12-17",
      p_bedtime: "23:30",
      p_woke_at: "07:15",
      p_feel: "too_high",
    });

    expect(await sentWithId(claimGoogleReview)(OTHER)).toEqual({ ok: true });
    expect(h.db.google_review_claims!.map((c) => c.customer_id)).toEqual([ME]);

    expect(await sentWithId(deleteSleepLog)(OTHER)).toEqual({ ok: true });
    expect(h.db.sleep_nights!.map((n) => n.customer_id)).toEqual([OTHER]);
  });
});

describe("markWashDone", () => {
  it("ticks an open wash with the pillow count the server works out", async () => {
    expect(await markWashDone("case", "2026-12-18")).toEqual({ ok: true, points: 2, monthPoints: 0 });
    expect(rpcCalls("record_care_tick").map((c) => c.args.p_pillows)).toEqual([2]);
  });

  it("refuses a wash that is ahead", async () => {
    expect(await markWashDone("sheets", "2026-12-25")).toEqual({ ok: false, error: "This wash can't be ticked today." });
    expect(h.calls).toEqual([]);
  });

  it("refuses a wash that has moved on", async () => {
    expect(await markWashDone("sheets", "2026-12-11")).toEqual({ ok: false, error: "This wash can't be ticked today." });
    expect(h.calls).toEqual([]);
  });

  it("refuses a wash already ticked, a date with no wash and a task that does not exist", async () => {
    expect(await markWashDone("sheets", "2026-12-04")).toEqual({ ok: false, error: "This wash is already ticked." });
    expect(await markWashDone("sheets", "2026-12-17")).toEqual({ ok: false, error: "This wash can't be ticked today." });
    expect(await markWashDone("whole", "2026-12-18")).toEqual({ ok: false, error: "This wash can't be ticked today." });
    expect(await markWashDone("towels", "2026-12-18")).toEqual({ ok: false, error: "Choose a wash to tick." });
    expect(h.calls).toEqual([]);
  });

  it("pays the month only with the tick that leaves no wash of the month open or ahead", async () => {
    await markWashDone("sheets", "2026-12-18");
    await markWashDone("case", "2026-12-18");
    expect(rpcCalls("grant_care_month")).toEqual([]);

    at("2026-12-25T04:00:00Z");
    expect(await markWashDone("sheets", "2026-12-25")).toEqual({ ok: true, points: 2, monthPoints: 5 });
    expect(rpcCalls("grant_care_month").map((c) => c.args)).toEqual([{ p_customer_id: ME, p_month: "2026-12" }]);
  });

  it("does not pay the month for a tick the database turned down as the same round", async () => {
    at("2026-12-25T04:00:00Z");
    h.db.care_ticks!.push({ customer_id: ME, task: "sheets", due_on: "2026-12-18", pillows: 2 });
    h.db.care_ticks!.push({ customer_id: ME, task: "case", due_on: "2026-12-18", pillows: 2 });
    h.sameRound = true;
    expect(await markWashDone("sheets", "2026-12-25")).toEqual({ ok: true, points: 0, monthPoints: 0 });
    expect(h.calls.map((c) => c.fn)).toEqual(["record_care_tick"]);
  });

  it("keeps the tick when the month payment fails", async () => {
    at("2026-12-25T04:00:00Z");
    h.db.care_ticks!.push({ customer_id: ME, task: "sheets", due_on: "2026-12-18", pillows: 2 });
    h.db.care_ticks!.push({ customer_id: ME, task: "case", due_on: "2026-12-18", pillows: 2 });
    h.failMonth = true;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await markWashDone("sheets", "2026-12-25")).toEqual({ ok: true, points: 2, monthPoints: 0 });
    expect(h.calls.map((c) => c.fn)).toEqual(["record_care_tick", "grant_care_month"]);
    expect(h.db.care_ticks!.map((t) => t.due_on)).toContain("2026-12-25");
    expect(error).toHaveBeenCalledWith("[care] month points failed", expect.stringContaining("timeout"));
    error.mockRestore();
  });
  it("keeps the tick and its points when the read after it fails", async () => {
    at("2026-12-25T04:00:00Z");
    h.db.care_ticks!.push({ customer_id: ME, task: "sheets", due_on: "2026-12-18", pillows: 2 });
    h.db.care_ticks!.push({ customer_id: ME, task: "case", due_on: "2026-12-18", pillows: 2 });
    h.failTicksReload = true;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await markWashDone("sheets", "2026-12-25")).toEqual({ ok: true, points: 2, monthPoints: 0 });
    expect(h.calls.map((c) => c.fn)).toEqual(["record_care_tick"]);
    expect(error).toHaveBeenCalledWith("[care] month points failed", "statement timeout");
    error.mockRestore();
  });
});

describe("markWashDone for a pillow with no delivery here", () => {
  const SHOPIFY = "aaaaaaaa-0000-4000-8000-000000000003";

  beforeEach(() => {
    h.sessionCustomerId = SHOPIFY;
    h.db.customers!.push({ id: SHOPIFY, wash_day: 5 });
    h.db.migrated_customers = [{ customer_id: SHOPIFY, shopify_orders_count: 2, imported_at: "2026-10-19T17:00:00Z" }];
    h.db.customer_pillows = [{ customer_id: SHOPIFY, sleeper_id: null, linked_at: "2026-12-01T03:00:00Z" }];
  });

  it("ticks a Shopify-era Customer's linked pillow with the one pillow the calendar showed", async () => {
    const state = await loadCareState(fakeSupabaseAdmin(h.db) as never, SHOPIFY, "2026-12-18");
    const shown = findWash({ ...state, amounts: { sheets: 1, case: 2, whole: 5 } }, "2026-12-18", "case", "2026-12-18");
    expect(shown).toMatchObject({ state: "open", pillows: 1, points: 2 });

    expect(await markWashDone("case", "2026-12-18")).toEqual({ ok: true, points: 1, monthPoints: 0 });
    expect(rpcCalls("record_care_tick").map((c) => c.args)).toEqual([
      { p_customer_id: SHOPIFY, p_task: "case", p_due_on: "2026-12-18", p_pillows: shown!.pillows },
    ]);
  });

  it("counts the person once when a pillow delivered here joins the linked one", async () => {
    h.db.customer_purchase_lines!.push({
      customer_id: SHOPIFY, product_type: "pillow", tier: "basic", order_id: "o-3", order_item_id: "i-3", paid_at: "2026-11-30T04:00:00Z",
    });
    h.db.order_items!.push({ id: "i-3", quantity: 1, returned_quantity: 0 });
    h.db.orders!.push({ id: "o-3", customer_id: SHOPIFY, delivered_at: "2026-12-04T04:00:00Z" });
    expect(await markWashDone("sheets", "2026-12-18")).toEqual({ ok: true, points: 1, monthPoints: 0 });
    expect(rpcCalls("record_care_tick").map((c) => c.args.p_pillows)).toEqual([1]);
  });

  it("pays what Up next showed on 18 Dec when the pillows on record are delivered here on 19 Dec", async () => {
    h.db.customer_sleepers = [{ id: "s-mum", customer_id: SHOPIFY, name: "Mum", created_at: "2026-10-01T04:00:00Z" }];
    h.db.customer_pillows!.push({ customer_id: SHOPIFY, sleeper_id: "s-mum", linked_at: "2026-12-01T03:00:00Z" });
    const read = async (today: string) => ({ ...(await loadCareState(fakeSupabaseAdmin(h.db) as never, SHOPIFY, today)), amounts: { sheets: 1, case: 2, whole: 5 } });
    const shown = findWash(await read("2026-12-18"), "2026-12-18", "case", "2026-12-18");
    expect(shown).toMatchObject({ state: "open", pillows: 2, points: 4 });

    h.db.customer_purchase_lines!.push({
      customer_id: SHOPIFY, product_type: "pillow", tier: "premium", order_id: "o-3", order_item_id: "i-3", paid_at: "2026-12-10T04:00:00Z",
    });
    h.db.order_items!.push({ id: "i-3", quantity: 2, returned_quantity: 0 });
    h.db.order_item_sleepers = [{ order_item_id: "i-3", unit: 1, sleeper_id: "s-mum", removed_at: null }];
    h.db.orders!.push({ id: "o-3", customer_id: SHOPIFY, delivered_at: "2026-12-19T02:00:00Z" });
    at("2026-12-19T04:00:00Z");
    expect(findWash(await read("2026-12-19"), "2026-12-19", "case", "2026-12-18")).toMatchObject({ state: "open", pillows: 2, points: 4 });
    expect(await markWashDone("case", "2026-12-18")).toEqual({ ok: true, points: 2, monthPoints: 0 });
    expect(rpcCalls("record_care_tick").map((c) => c.args)).toEqual([
      { p_customer_id: SHOPIFY, p_task: "case", p_due_on: "2026-12-18", p_pillows: shown!.pillows },
    ]);
  });
});

describe("markWashDone after Staff re-save a link", () => {
  it("pays the 18 Dec case for Mum's pillow, linked 2 Nov, when her re-adjustment is saved on 19 Dec", async () => {
    h.db.order_items!.find((i) => i.id === "i-1")!.quantity = 1;
    h.db.customer_sleepers = [{ id: "s-mum", customer_id: ME, name: "Mum", created_at: "2026-10-01T04:00:00Z" }];
    h.db.customer_pillows = [{ customer_id: ME, sleeper_id: "s-mum", linked_at: "2026-11-02T03:00:00Z" }];
    const shown = findWash({ ...(await loadCareState(fakeSupabaseAdmin(h.db) as never, ME, "2026-12-18")), amounts: { sheets: 1, case: 2, whole: 5 } }, "2026-12-18", "case", "2026-12-18");
    expect(shown).toMatchObject({ state: "open", pillows: 2, points: 4 });

    h.db.customer_pillows[0]!.linked_at = "2026-12-19T02:00:00Z";
    at("2026-12-19T04:00:00Z");
    expect(await markWashDone("case", "2026-12-18")).toEqual({ ok: true, points: 2, monthPoints: 0 });
    expect(rpcCalls("record_care_tick").map((c) => c.args)).toEqual([{ p_customer_id: ME, p_task: "case", p_due_on: "2026-12-18", p_pillows: 2 }]);
  });
});

describe("markWashDone for a whole wash whose date moved after it was ticked", () => {
  it("refuses Fri 13 Nov 2026 after the 4 Dec 2026 whole wash was ticked and a re-adjustment on 7 Dec puts the holder on record from a 10 Nov 2025 fitting, and pays Fri 12 Nov 2027", async () => {
    h.db.customer_purchase_lines = [
      { customer_id: ME, product_type: "pillow", tier: "premium", order_id: "o-1", order_item_id: "i-1", paid_at: "2025-11-25T04:00:00Z" },
    ];
    h.db.order_items = [{ id: "i-1", quantity: 1, returned_quantity: 0 }];
    h.db.orders = [{ id: "o-1", customer_id: ME, delivered_at: "2025-12-02T04:00:00Z" }];
    h.db.customer_fittings = [{ id: "f-1", customer_id: ME, sleeper_id: null, fitted_at: "2025-11-10T03:00:00Z" }];
    h.db.care_ticks = [];
    h.db.points_ledger = [];
    at("2026-12-04T04:00:00Z");
    expect(await markWashDone("whole", "2026-12-04")).toMatchObject({ ok: true });

    h.db.customer_pillows = [{ customer_id: ME, sleeper_id: null, linked_at: "2026-12-07T03:00:00Z" }];
    at("2026-12-07T04:00:00Z");
    expect(await markWashDone("whole", "2026-11-13")).toEqual({ ok: false, error: "This wash can't be ticked today." });

    at("2027-11-12T04:00:00Z");
    expect(await markWashDone("whole", "2027-11-12")).toMatchObject({ ok: true });
    expect(rpcCalls("record_care_tick").map((c) => [c.args.p_task, c.args.p_due_on, c.args.p_pillows])).toEqual([
      ["whole", "2026-12-04", 1],
      ["whole", "2027-11-12", 1],
    ]);
  });
});

describe("markWashDone when a pillow is named for someone else", () => {
  it("pays the 11 Dec sheets and the 20 Nov case for P1 alone after P1, delivered 18 Aug and kept as the holder's, is named Mum's on 17 Dec and P2 came on 16 Dec", async () => {
    h.db.customer_sleepers = [{ id: "s-mum", customer_id: ME, name: "Mum", created_at: "2026-08-01T04:00:00Z" }];
    h.db.customer_purchase_lines = [
      { customer_id: ME, product_type: "pillow", tier: "premium", order_id: "o-1", order_item_id: "i-1", paid_at: "2026-08-12T04:00:00Z" },
      { customer_id: ME, product_type: "pillow", tier: "basic", order_id: "o-3", order_item_id: "i-3", paid_at: "2026-12-10T04:00:00Z" },
    ];
    h.db.order_items = [
      { id: "i-1", quantity: 1, returned_quantity: 0 },
      { id: "i-3", quantity: 1, returned_quantity: 0 },
    ];
    h.db.orders = [
      { id: "o-1", customer_id: ME, delivered_at: "2026-08-18T04:00:00Z" },
      { id: "o-3", customer_id: ME, delivered_at: "2026-12-16T04:00:00Z" },
    ];
    h.db.care_ticks = [];
    h.db.order_item_sleepers = [];
    await loadCareState(fakeSupabaseAdmin(h.db) as never, ME, "2026-12-15");
    h.db.order_item_sleepers.push({ order_item_id: "i-1", unit: 1, sleeper_id: "s-mum", removed_at: null });
    at("2026-12-17T04:00:00Z");
    await markWashDone("sheets", "2026-12-11");
    await markWashDone("case", "2026-11-20");
    expect(rpcCalls("record_care_tick").map((c) => [c.args.p_task, c.args.p_due_on, c.args.p_pillows])).toEqual([
      ["sheets", "2026-12-11", 1],
      ["case", "2026-11-20", 1],
    ]);
  });

  it("pays the 20 Nov case and the 11 Dec sheets for P1 alone when P1, named for Mum on 10 Dec, is answered the holder's on 17 Dec after P2 came on 16 Dec", async () => {
    h.db.customer_sleepers = [{ id: "s-mum", customer_id: ME, name: "Mum", created_at: "2026-08-01T04:00:00Z" }];
    h.db.customer_pillows = [{ customer_id: ME, sleeper_id: null, linked_at: "2026-11-01T03:00:00Z" }];
    h.db.customer_purchase_lines = [
      { customer_id: ME, product_type: "pillow", tier: "premium", order_id: "o-1", order_item_id: "i-1", paid_at: "2026-12-01T04:00:00Z" },
      { customer_id: ME, product_type: "pillow", tier: "basic", order_id: "o-3", order_item_id: "i-3", paid_at: "2026-12-10T04:00:00Z" },
    ];
    h.db.order_items = [
      { id: "i-1", quantity: 1, returned_quantity: 0 },
      { id: "i-3", quantity: 1, returned_quantity: 0 },
    ];
    h.db.orders = [
      { id: "o-1", customer_id: ME, delivered_at: "2026-12-10T04:00:00Z" },
      { id: "o-3", customer_id: ME, delivered_at: "2026-12-16T04:00:00Z" },
    ];
    h.db.care_ticks = [];
    h.db.order_item_sleepers = [{ order_item_id: "i-1", unit: 1, sleeper_id: "s-mum", removed_at: null }];
    await loadCareState(fakeSupabaseAdmin(h.db) as never, ME, "2026-12-10");
    await loadCareState(fakeSupabaseAdmin(h.db) as never, ME, "2026-12-16");
    h.db.order_item_sleepers[0]!.sleeper_id = null;
    at("2026-12-17T04:00:00Z");
    await markWashDone("case", "2026-11-20");
    await markWashDone("sheets", "2026-12-11");
    expect(rpcCalls("record_care_tick").map((c) => [c.args.p_task, c.args.p_due_on, c.args.p_pillows])).toEqual([
      ["case", "2026-11-20", 1],
      ["sheets", "2026-12-11", 1],
    ]);
  });
});

describe("setWashDay", () => {
  it("takes a day from 1 to 7 only", async () => {
    for (const bad of [0, 8, 2.5, "5", null]) expect(await setWashDay(bad, [])).toEqual({ ok: false, error: "Choose a day of the week." });
    expect(await setWashDay(1, ["sheets:2026-12-18"])).toEqual({ ok: true });
    expect(h.db.customers!.find((c) => c.id === ME)?.wash_day).toBe(1);
  });

  it("keeps the Singapore day it changed, and not when the same day is saved again", async () => {
    at("2026-12-17T17:30:00Z");
    expect(await setWashDay(6, [])).toEqual({ ok: true });
    expect(h.db.customers!.map((c) => [c.id, c.wash_day, c.wash_day_set_on ?? null])).toEqual([
      [ME, 6, "2026-12-18"],
      [OTHER, 5, null],
    ]);
    at("2026-12-20T04:00:00Z");
    expect(await setWashDay(6, [])).toEqual({ ok: true });
    expect(h.db.customers!.find((c) => c.id === ME)?.wash_day_set_on).toBe("2026-12-18");
  });

  it("never reopens a wash that had moved on, and the new day's washes tick as usual", async () => {
    h.db.orders!.find((o) => o.id === "o-1")!.delivered_at = "2026-08-18T04:00:00Z";
    expect(await setWashDay(6, [])).toEqual({ ok: true });
    expect(await markWashDone("case", "2026-11-21")).toEqual({ ok: false, error: "This wash can't be ticked today." });
    expect(h.calls).toEqual([]);

    at("2026-12-19T04:00:00Z");
    expect(await markWashDone("sheets", "2026-12-19")).toEqual({ ok: true, points: 2, monthPoints: 0 });
    expect(rpcCalls("record_care_tick").map((c) => [c.args.p_due_on, c.args.p_pillows])).toEqual([["2026-12-19", 2]]);
  });
});

describe("setWashDay checks the washes the page showed would close", () => {
  const WASHES_CHANGED = { ok: false, error: "Your washes changed since this page loaded. Please choose again." };

  it("refuses a page that showed nothing closing when the change now closes washes, and keeps the wash day", async () => {
    const { revalidatePath } = await import("next/cache");
    vi.mocked(revalidatePath).mockClear();
    at("2026-12-20T04:00:00Z");
    const before = JSON.stringify(h.db.customers);
    expect(await setWashDay(6, [])).toEqual(WASHES_CHANGED);
    expect(await setWashDay(6, ["sheets:2026-12-18"])).toEqual(WASHES_CHANGED);
    expect(JSON.stringify(h.db.customers)).toBe(before);
    expect(revalidatePath).toHaveBeenCalledWith("/[lang]/account", "layout");
  });

  it("saves when every wash closing was shown, in any order and with washes no longer closing", async () => {
    at("2026-12-20T04:00:00Z");
    expect(await setWashDay(6, ["case:2026-12-18", "sheets:2026-12-18", "sheets:2026-12-11"])).toEqual({ ok: true });
    expect(h.db.customers!.map((c) => [c.id, c.wash_day, c.wash_day_set_on ?? null])).toEqual([
      [ME, 6, "2026-12-20"],
      [OTHER, 5, null],
    ]);
  });

  it("saves a day that closes nothing with an empty list", async () => {
    at("2026-12-17T04:00:00Z");
    h.db.care_ticks!.push({ customer_id: ME, task: "sheets", due_on: "2026-12-11", pillows: 2 });
    expect(await setWashDay(6, [])).toEqual({ ok: true });
    expect(h.db.customers!.find((c) => c.id === ME)?.wash_day).toBe(6);
  });

  it("refuses a list that is not wash keys, and writes nothing", async () => {
    const before = JSON.stringify(h.db);
    for (const bad of [undefined, null, "sheets:2026-12-18", [5], ["towels:2026-12-18"], ["sheets:18 Dec"], Array(21).fill("sheets:2026-12-18")])
      expect(await setWashDay(7, bad)).toEqual(WASHES_CHANGED);
    expect(JSON.stringify(h.db)).toBe(before);
  });
});

describe("logSleep and deleteSleepLog", () => {
  it("logs last night or the night before, nothing else", async () => {
    expect(await logSleep("2026-12-16", "23:00", "07:00", null)).toEqual({ ok: true, points: 1 });
    expect(await logSleep("2026-12-15", "23:00", "07:00", null)).toEqual({ ok: false, error: "Log last night or the night before." });
    expect(await logSleep("2026-12-18", "23:00", "07:00", null)).toEqual({ ok: false, error: "Log last night or the night before." });
    expect(await logSleep("2026-12-17", "25:00", "07:00", null)).toEqual({ ok: false, error: "Add when you went to bed and woke up." });
    expect(await logSleep("2026-12-17", "23:00", "07:00", "great")).toEqual({ ok: false, error: "Add when you went to bed and woke up." });
    expect(rpcCalls("log_sleep_night")).toHaveLength(1);
  });

  it("refuses a wake time before bedtime on the same evening, saying why, and saves nothing", async () => {
    expect(await logSleep("2026-12-17", "23:30", "22:00", "too_high")).toEqual({
      ok: false,
      error: "That's more than 16 hours of sleep. Check bedtime and woke up.",
    });
    expect(rpcCalls("log_sleep_night")).toEqual([]);
    expect(await logSleep("2026-12-17", "23:30", "07:00", "too_high")).toEqual({ ok: true, points: 1 });
  });

  it("deletes every night of the sleep log and leaves the points", async () => {
    h.db.points_ledger!.push({ customer_id: ME, kind: "sleep_logged", activity_key: "2026-12-16", points: 1 });
    await deleteSleepLog();
    expect(h.db.sleep_nights!.filter((n) => n.customer_id === ME)).toEqual([]);
    expect(h.db.points_ledger!.map((e) => e.kind)).toEqual(["care_done", "sleep_logged"]);
  });
});

describe("claimGoogleReview", () => {
  const WRITE_FIRST = { ok: false, error: "Write a review on mpillow.com first." };
  const reviewOf = (status: string, rating = 4, createdAt = "2026-12-16T02:00:00.000Z") => ({
    id: `r-${status}`,
    customer_id: ME,
    product_id: PREMIUM,
    status,
    rating,
    created_at: createdAt,
  });

  it("writes the claim once", async () => {
    await claimGoogleReview();
    await claimGoogleReview();
    expect(h.db.google_review_claims).toEqual([expect.objectContaining({ customer_id: ME })]);
  });

  it.each([
    ["no review", []],
    ["only a rejected review", [reviewOf("rejected", 5)]],
    ["only another Customer's review", [{ ...reviewOf("approved"), customer_id: OTHER }]],
  ])("refuses a Customer with %s and writes nothing", async (_, reviews) => {
    h.db.product_reviews = reviews;
    expect(await claimGoogleReview()).toEqual(WRITE_FIRST);
    expect(h.db.google_review_claims).toEqual([]);
  });

  it("refuses a review of a product the Customer did not buy", async () => {
    h.db.customer_purchase_lines = h.db.customer_purchase_lines!.filter((l) => l.customer_id !== ME);
    expect(await claimGoogleReview()).toEqual(WRITE_FIRST);
    expect(h.db.google_review_claims).toEqual([]);
  });

  it.each([
    ["pending", 1],
    ["approved", 5],
  ])("accepts a Customer with a %s review (%i stars)", async (status, rating) => {
    h.db.product_reviews = [reviewOf(status, rating)];
    expect(await claimGoogleReview()).toEqual({ ok: true });
    expect(h.db.google_review_claims).toEqual([expect.objectContaining({ customer_id: ME })]);
  });

  it.each(["approved", "pending"])("accepts an older %s review that a newer rejected one of the same product does not hide", async (status) => {
    h.db.product_reviews = [reviewOf("rejected", 2, "2026-12-17T02:00:00.000Z"), reviewOf(status, 4, "2026-12-01T02:00:00.000Z")];
    expect(await claimGoogleReview()).toEqual({ ok: true });
    expect(h.db.google_review_claims).toEqual([expect.objectContaining({ customer_id: ME })]);
  });
});
