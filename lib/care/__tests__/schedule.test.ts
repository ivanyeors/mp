import { describe, expect, it } from "vitest";

import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  findWash,
  firstDueOn,
  isoWeekday,
  monthComplete,
  monthProgress,
  openWashes,
  upcomingWash,
  washDates,
  washesClosedBy,
  type CareInput,
  type CareTick,
  type WashDay,
} from "../schedule";
import { loadCareState } from "../server";

const AMOUNTS = { sheets: 1, case: 2, whole: 5 };
const NOV = { arrivedOn: "2026-11-20" };
const AUG = { arrivedOn: "2026-08-18" };

const tick = (task: CareTick["task"], dueOn: string, pillows = 1): CareTick => ({ task, dueOn, pillows, points: AMOUNTS[task] * pillows });

const account = (over: Partial<CareInput> = {}): CareInput => ({
  washDay: 5,
  washDaySetOn: null,
  pillows: [NOV],
  ticks: [],
  amounts: AMOUNTS,
  ...over,
});

const brief = (w: { task: string; dueOn: string; state: string }) => `${w.dueOn} ${w.task} ${w.state}`;

describe("the wash schedule, wash day Friday", () => {
  it("a pillow that arrived on Fri 20 Nov is not due that day, and is due Fri 27 Nov", () => {
    expect(firstDueOn("2026-11-20", 5)).toBe("2026-11-27");
    const nov = washDates(account(), "2026-11-30", "2026-11-01", "2026-11-30");
    expect(nov.map(brief)).toEqual(["2026-11-27 sheets open"]);
    expect(findWash(account(), "2026-11-30", "sheets", "2026-11-20")).toBeNull();
    expect(findWash(account(), "2026-11-30", "case", "2026-11-20")).toBeNull();
  });

  it("puts pillow cases on the third wash day of each month: 18 Dec 2026 and 15 Jan 2027", () => {
    const cases = washDates(account(), "2026-11-27", "2026-11-01", "2027-01-31").filter((w) => w.task === "case");
    expect(cases.map((w) => w.dueOn)).toEqual(["2026-12-18", "2027-01-15"]);
  });

  it("puts the whole wash on the first wash day on or after the anniversary of the earliest pillow, every pillow together", () => {
    const whole = upcomingWash(account({ pillows: [NOV, AUG] }), "2026-12-18", "whole");
    expect(whole).toMatchObject({ dueOn: "2027-08-20", pillows: 2, state: "ahead", points: 10 });
    expect(washDates(account({ pillows: [NOV, AUG] }), "2026-12-18", "2026-08-01", "2027-08-19").some((w) => w.task === "whole")).toBe(false);
  });

  it("moves the whole wash to the next earliest pillow when that is the earliest still held", () => {
    expect(upcomingWash(account(), "2026-12-18", "whole")?.dueOn).toBe("2027-11-26");
  });

  it("on Fri 18 Dec: 11 Dec has moved on, 18 Dec sheets and case are open, and December has 4 washes not moved on", () => {
    const input = account({ pillows: [NOV, AUG], ticks: [tick("sheets", "2026-12-04", 2)] });
    const dec = washDates(input, "2026-12-18", "2026-12-01", "2026-12-31");
    expect(dec.map(brief)).toEqual([
      "2026-12-04 sheets done",
      "2026-12-11 sheets moved_on",
      "2026-12-18 sheets open",
      "2026-12-18 case open",
      "2026-12-25 sheets ahead",
    ]);
    expect(dec.find((w) => w.dueOn === "2026-12-11")?.points).toBe(0);
    expect(dec.find((w) => w.dueOn === "2026-12-18" && w.task === "sheets")).toMatchObject({ pillows: 2, points: 2 });
    expect(dec.find((w) => w.task === "case")).toMatchObject({ pillows: 2, points: 4, lastOpenOn: "2027-01-14" });
    expect(monthProgress(input, "2026-12-18", "2026-12")).toEqual({
      month: "2026-12",
      washes: 4,
      done: 1,
      open: 2,
      ahead: 1,
      movedOn: 1,
    });
    expect(openWashes(input, "2026-12-18").map(brief)).toEqual(["2026-12-18 sheets open", "2026-12-18 case open"]);
  });

  it("counts only the pillows due on a date", () => {
    const input = account({ pillows: [AUG, { arrivedOn: "2026-12-12" }] });
    const dec = washDates(input, "2026-12-31", "2026-12-11", "2026-12-18").filter((w) => w.task === "sheets");
    expect(dec.map((w) => [w.dueOn, w.pillows])).toEqual([
      ["2026-12-11", 1],
      ["2026-12-18", 2],
    ]);
  });

  it("has no wash dates without a pillow", () => {
    expect(washDates(account({ pillows: [] }), "2026-12-18", "2026-01-01", "2027-12-31")).toEqual([]);
  });
});

describe("changing the wash day", () => {
  const ticks = [tick("sheets", "2026-12-04"), tick("sheets", "2026-12-11")];
  const today = "2026-12-16";
  const sunday = account({ washDay: 7, pillows: [NOV, AUG], ticks });

  it("moves every future date to Sunday", () => {
    const future = washDates(sunday, today, "2026-12-17", "2027-12-31");
    expect(future.length).toBeGreaterThan(50);
    expect(future.every((w) => isoWeekday(w.dueOn) === 7)).toBe(true);
    expect(future.filter((w) => w.task === "case").slice(0, 2).map((w) => w.dueOn)).toEqual(["2026-12-20", "2027-01-17"]);
    expect(upcomingWash(sunday, today, "whole")?.dueOn).toBe("2027-08-22");
    const friday = washDates({ ...sunday, washDay: 5 }, today, "2026-12-17", "2027-12-31");
    expect(friday.every((w) => isoWeekday(w.dueOn) === 5)).toBe(true);
  });

  it("keeps past ticks on their own dates", () => {
    const dec = washDates(sunday, today, "2026-12-01", "2026-12-31").filter((w) => w.state === "done");
    expect(dec.map(brief)).toEqual(["2026-12-04 sheets done", "2026-12-11 sheets done"]);
  });

  it("does not offer again a week already ticked", () => {
    expect(openWashes(sunday, today).map(brief)).toEqual(["2026-11-15 case open"]);
    expect(findWash(sunday, today, "sheets", "2026-12-13")).toBeNull();
    expect(upcomingWash(sunday, today, "sheets")?.dueOn).toBe("2026-12-20");
  });

  it("never opens a second wash of the same round by changing the day again and again", () => {
    const today = "2026-12-18";
    const days = [1, 2, 3, 4, 5, 6, 7] as WashDay[];
    for (const order of [days, [...days].reverse()]) {
      const ticks: CareTick[] = [];
      for (const washDay of order) {
        const input = account({ washDay, pillows: [AUG], ticks });
        for (const w of openWashes(input, today)) ticks.push(tick(w.task, w.dueOn));
      }
      expect(ticks.filter((t) => t.task === "sheets")).toHaveLength(1);
      const cases = ticks.filter((t) => t.task === "case").map((t) => t.dueOn.slice(0, 7));
      expect(cases.length).toBeGreaterThan(0);
      expect(new Set(cases).size).toBe(cases.length);
    }
  });

  it("keeps every wash day from 1 to 7 on its own weekday", () => {
    for (const day of [1, 2, 3, 4, 5, 6, 7] as WashDay[]) {
      const dates = washDates(account({ washDay: day }), "2026-11-20", "2026-11-21", "2027-06-30");
      expect(dates.length).toBeGreaterThan(30);
      expect(dates.every((w) => isoWeekday(w.dueOn) === day)).toBe(true);
    }
  });
});

describe("the month is complete", () => {
  it("only after the tick that leaves no wash of the month open or ahead", () => {
    const ticks = [tick("sheets", "2026-12-04")];
    expect(monthComplete(account({ ticks }), "2026-12-25", "2026-12")).toBe(false);

    ticks.push(tick("case", "2026-12-18"));
    expect(monthComplete(account({ ticks }), "2026-12-25", "2026-12")).toBe(false);

    ticks.push(tick("sheets", "2026-12-25"));
    expect(monthComplete(account({ ticks }), "2026-12-25", "2026-12")).toBe(true);
    expect(monthProgress(account({ ticks }), "2026-12-25", "2026-12")).toMatchObject({ washes: 3, done: 3, movedOn: 2 });
  });

  it("not while a wash of the month is still ahead", () => {
    const ticks = [tick("sheets", "2026-12-04"), tick("sheets", "2026-12-11"), tick("sheets", "2026-12-18"), tick("case", "2026-12-18")];
    expect(monthComplete(account({ ticks }), "2026-12-18", "2026-12")).toBe(false);
    expect(monthComplete(account({ ticks: [...ticks, tick("sheets", "2026-12-25")] }), "2026-12-25", "2026-12")).toBe(true);
  });

  it("never when nothing in it was ticked", () => {
    expect(monthProgress(account(), "2027-02-20", "2027-01")).toMatchObject({ washes: 0, done: 0, open: 0, ahead: 0, movedOn: 6 });
    expect(monthComplete(account(), "2027-02-20", "2027-01")).toBe(false);
    expect(monthComplete(account({ pillows: [] }), "2027-02-20", "2027-01")).toBe(false);
  });
});

const CUSTOMER = "c-1";

function careDb(): FakeDb {
  return {
    customers: [{ id: CUSTOMER, wash_day: 5 }],
    customer_purchase_lines: [
      { customer_id: CUSTOMER, product_type: "pillow", tier: "premium", order_id: "o-1", order_item_id: "i-1", paid_at: "2026-11-14T04:00:00Z" },
      { customer_id: CUSTOMER, product_type: "pillow", tier: "basic", order_id: "o-2", order_item_id: "i-2", paid_at: "2026-08-12T04:00:00Z" },
      { customer_id: CUSTOMER, product_type: "pillow", tier: "basic", order_id: "o-3", order_item_id: "i-3", paid_at: "2026-12-10T04:00:00Z" },
      { customer_id: "c-2", product_type: "pillow", tier: "basic", order_id: "o-4", order_item_id: "i-4", paid_at: "2025-12-28T04:00:00Z" },
    ],
    order_items: [
      { id: "i-1", quantity: 2, returned_quantity: 0 },
      { id: "i-2", quantity: 2, returned_quantity: 1 },
      { id: "i-3", quantity: 1, returned_quantity: 0 },
      { id: "i-4", quantity: 1, returned_quantity: 0 },
      { id: "i-5", quantity: 1, returned_quantity: 0 },
    ],
    orders: [
      { id: "o-1", customer_id: CUSTOMER, delivered_at: "2026-11-19T17:30:00Z" },
      { id: "o-2", customer_id: CUSTOMER, delivered_at: "2026-08-18T04:00:00Z" },
      { id: "o-3", customer_id: CUSTOMER, delivered_at: null },
      { id: "o-4", customer_id: "c-2", delivered_at: "2026-01-01T04:00:00Z" },
    ],
    care_ticks: [{ customer_id: CUSTOMER, task: "sheets", due_on: "2026-12-04", pillows: 3 }],
    points_ledger: [
      { customer_id: CUSTOMER, kind: "care_done", activity_key: "sheets:2026-12-04", points: 3 },
      { customer_id: CUSTOMER, kind: "earn", activity_key: null, points: 40 },
    ],
  };
}

const admin = (db: FakeDb) => fakeSupabaseAdmin(db) as unknown as SupabaseClient;

describe("loadCareState", () => {
  it("holds each pillow unit not returned, by its Singapore day of arrival, and the ticks with their points", async () => {
    const state = await loadCareState(admin(careDb()), CUSTOMER, "2026-12-18");
    expect(state.washDay).toBe(5);
    expect(state.pillows.map((p) => [p.arrivedOn, p.orderItemId, p.unit, p.tier])).toEqual([
      ["2026-08-18", "i-2", 1, "basic"],
      ["2026-11-20", "i-1", 1, "premium"],
      ["2026-11-20", "i-1", 2, "premium"],
    ]);
    expect(state.ticks).toEqual([{ task: "sheets", dueOn: "2026-12-04", pillows: 3, points: 3 }]);
  });

  it("a bolster adds nothing", async () => {
    const db = careDb();
    db.customer_purchase_lines.push({ customer_id: CUSTOMER, product_type: "bolster", tier: null, order_id: "o-1", order_item_id: "i-5", paid_at: "2026-11-14T04:00:00Z" });
    db.customer_bolsters = [{ customer_id: CUSTOMER, length: "medium", linked_at: "2026-12-01T04:00:00Z" }];
    const withBolster = await loadCareState(admin(db), CUSTOMER, "2026-12-18");
    const without = await loadCareState(admin(careDb()), CUSTOMER, "2026-12-18");
    expect(withBolster).toEqual(without);
    const input = { ...withBolster, amounts: AMOUNTS };
    expect(washDates(input, "2026-12-18", "2026-12-18", "2026-12-18").map((w) => w.pillows)).toEqual([3, 3]);
  });

  it("does not count a pillow that has not arrived by today", async () => {
    const state = await loadCareState(admin(careDb()), CUSTOMER, "2026-11-19");
    expect(state.pillows.map((p) => p.arrivedOn)).toEqual(["2026-08-18"]);
  });

  it("reads the wash day, Friday when unset, and the day it last changed", async () => {
    const db = careDb();
    db.customers = [{ id: CUSTOMER, wash_day: 7, wash_day_set_on: "2026-12-16" }];
    expect(await loadCareState(admin(db), CUSTOMER, "2026-12-18")).toMatchObject({ washDay: 7, washDaySetOn: "2026-12-16" });
    db.customers = [];
    expect(await loadCareState(admin(db), CUSTOMER, "2026-12-18")).toMatchObject({ washDay: 5, washDaySetOn: null });
  });

  it("says whose each ordered pillow is: the holder's, a Sleeper's, or someone not named yet", async () => {
    const db = careDb();
    db.customer_sleepers = [{ id: "s-mum", customer_id: CUSTOMER, name: "Mum", created_at: "2026-08-20T04:00:00Z" }];
    db.order_item_sleepers = [{ order_item_id: "i-2", unit: 1, sleeper_id: "s-mum", removed_at: null }];
    db.order_items.find((i) => i.id === "i-1")!.customization_snapshot = { result_id: "11111111-0000-4000-8000-000000000001", product_type: "pillow" };
    db.mp_config_responses = [{ id: "11111111-0000-4000-8000-000000000001", data: { pillowFor: "other" } }];
    const state = await loadCareState(admin(db), CUSTOMER, "2026-12-18");
    expect(state.pillows.map((p) => [p.orderItemId, p.unit, p.start, p.person])).toEqual([
      ["i-2", 1, "delivered", { sleeperId: "s-mum" }],
      ["i-1", 1, "delivered", null],
      ["i-1", 2, "delivered", null],
    ]);
  });
});

const ME = "c-on-record";

function onRecordDb(over: Partial<FakeDb> = {}): FakeDb {
  return {
    customers: [{ id: ME, wash_day: 5 }],
    customer_pillows: [{ customer_id: ME, sleeper_id: null, linked_at: "2026-12-01T03:00:00Z" }],
    customer_fittings: [
      { id: "f-1", customer_id: ME, sleeper_id: null, fitted_at: "2026-09-30T17:00:00Z" },
      { id: "f-2", customer_id: ME, sleeper_id: null, fitted_at: "2026-11-05T03:00:00Z" },
    ],
    ...over,
  };
}

const MIGRATED = { customer_id: ME, shopify_orders_count: 3, imported_at: "2026-10-19T17:00:00Z" };

const starts = async (db: FakeDb, today = "2026-12-18") =>
  (await loadCareState(admin(db), ME, today)).pillows.map((p) => [p.start, p.arrivedOn, p.person ? p.person.sleeperId : "?", p.orderId]);

describe("loadCareState, pillows with no delivery here", () => {
  it("a Migrated customer with only a Staff link gets washes from the import date", async () => {
    const db = onRecordDb({ migrated_customers: [MIGRATED] });
    expect(await starts(db)).toEqual([["imported", "2026-10-20", null, null]]);
    const state = await loadCareState(admin(db), ME, "2026-12-18");
    const input = { ...state, amounts: AMOUNTS };
    expect(washDates(input, "2026-12-18", "2026-10-01", "2026-10-31").map(brief)).toEqual([
      "2026-10-23 sheets moved_on",
      "2026-10-30 sheets moved_on",
    ]);
    expect(findWash(input, "2026-12-18", "sheets", "2026-12-18")).toMatchObject({ state: "open", pillows: 1, points: 1 });
    expect(upcomingWash(input, "2026-12-18", "whole")?.dueOn).toBe("2027-10-22");
  });

  it("a Shopify-era fitting is a pillow without a link; with no Shopify order, a fitting alone is none", async () => {
    expect(await starts(onRecordDb({ customer_pillows: [], migrated_customers: [MIGRATED] }))).toEqual([["imported", "2026-10-20", null, null]]);
    expect(await starts(onRecordDb({ customer_pillows: [], migrated_customers: [{ ...MIGRATED, shopify_orders_count: 0 }] }))).toEqual([]);
    expect(await starts(onRecordDb({ customer_pillows: [] }))).toEqual([]);
  });

  it("a linked pillow not from Shopify starts from the earliest fitting, and with no fitting from the link", async () => {
    expect(await starts(onRecordDb())).toEqual([["fitted", "2026-10-01", null, null]]);
    expect(await starts(onRecordDb({ migrated_customers: [{ ...MIGRATED, shopify_orders_count: 0 }] }))).toEqual([["fitted", "2026-10-01", null, null]]);
    expect(await starts(onRecordDb({ customer_fittings: [] }))).toEqual([["linked", "2026-12-01", null, null]]);
  });

  it("a newer fitting never moves the start: the 18 Dec washes stay open and the whole wash keeps its date", async () => {
    const db = onRecordDb();
    db.customer_fittings!.push({ id: "f-4", customer_id: ME, sleeper_id: null, fitted_at: "2026-12-19T02:00:00Z" });
    expect(await starts(db, "2026-12-19")).toEqual([["fitted", "2026-10-01", null, null]]);
    const input = { ...(await loadCareState(admin(db), ME, "2026-12-19")), amounts: AMOUNTS };
    expect(findWash(input, "2026-12-19", "case", "2026-12-18")).toMatchObject({ state: "open", pillows: 1, points: 2, lastOpenOn: "2027-01-14" });
    expect(upcomingWash(input, "2026-12-19", "whole")?.dueOn).toBe("2027-10-01");
  });

  it("a Sleeper's linked pillow, with no Shopify order, starts from that Sleeper's own earliest fitting, never the holder's", async () => {
    const db = onRecordDb({
      customer_sleepers: [{ id: "s-dad", customer_id: ME, name: "Dad", created_at: "2026-10-01T04:00:00Z" }],
      customer_pillows: [
        { customer_id: ME, sleeper_id: null, linked_at: "2026-12-01T03:00:00Z" },
        { customer_id: ME, sleeper_id: "s-dad", linked_at: "2026-12-02T03:00:00Z" },
      ],
      customer_fittings: [
        { id: "f-1", customer_id: ME, sleeper_id: null, fitted_at: "2026-11-05T03:00:00Z" },
        { id: "f-3", customer_id: ME, sleeper_id: "s-dad", fitted_at: "2026-11-12T03:00:00Z" },
        { id: "f-4", customer_id: ME, sleeper_id: "s-dad", fitted_at: "2026-12-10T03:00:00Z" },
      ],
    });
    expect(await starts(db)).toEqual([
      ["fitted", "2026-11-05", null, null],
      ["fitted", "2026-11-12", "s-dad", null],
    ]);
  });

  it("on an account with Shopify orders every pillow on record starts on the import date, a Sleeper's too, whatever its fittings", async () => {
    const db = onRecordDb({
      migrated_customers: [MIGRATED],
      customer_sleepers: [{ id: "s-dad", customer_id: ME, name: "Dad", created_at: "2024-11-20T04:00:00Z" }],
      customer_fittings: [{ id: "f-3", customer_id: ME, sleeper_id: "s-dad", fitted_at: "2024-12-03T03:00:00Z" }],
    });
    expect(await starts(db)).toEqual([
      ["imported", "2026-10-20", null, null],
      ["imported", "2026-10-20", "s-dad", null],
    ]);
    const input = { ...(await loadCareState(admin(db), ME, "2026-12-18")), amounts: AMOUNTS };
    expect(openWashes(input, "2026-12-18").map(brief)).toEqual(["2026-12-18 sheets open", "2026-12-18 case open"]);
    expect(upcomingWash(input, "2026-12-18", "whole")?.dueOn).toBe("2027-10-22");
  });

  const deliveredHere = (deliveredAt: string, over: { sleeperId?: string } = {}) => ({
    customer_purchase_lines: [{ customer_id: ME, product_type: "pillow", tier: "premium", order_id: "o-9", order_item_id: "i-9", paid_at: "2026-11-30T04:00:00Z" }],
    order_items: [{ id: "i-9", quantity: 1, returned_quantity: 0 }],
    orders: [{ id: "o-9", customer_id: ME, delivered_at: deliveredAt }],
    order_item_sleepers: over.sleeperId ? [{ order_item_id: "i-9", unit: 1, sleeper_id: over.sleeperId, removed_at: null }] : [],
  });

  it("counts a person once, from the earlier of the pillow delivered here and the pillow on record", async () => {
    const db = onRecordDb({ migrated_customers: [MIGRATED], ...deliveredHere("2026-12-04T04:00:00Z") });
    expect(await starts(db)).toEqual([["imported", "2026-10-20", null, "o-9"]]);
    expect((await loadCareState(admin(db), ME, "2026-12-18")).pillows[0]).toMatchObject({ tier: "premium", deliveredOn: "2026-12-04" });
    expect(await starts(db, "2026-12-03")).toEqual([["imported", "2026-10-20", null, null]]);
    const earlier = onRecordDb({ customer_fittings: [], customer_pillows: [{ customer_id: ME, sleeper_id: null, linked_at: "2026-12-10T03:00:00Z" }], ...deliveredHere("2026-12-04T04:00:00Z") });
    expect(await starts(earlier)).toEqual([["delivered", "2026-12-04", null, "o-9"]]);
  });

  it("keeps the 18 Dec washes open and the whole wash on its date when the holder's pillow is delivered here on 19 Dec", async () => {
    const db = onRecordDb({ migrated_customers: [MIGRATED], ...deliveredHere("2026-12-19T02:00:00Z") });
    const on = async (today: string) => ({ ...(await loadCareState(admin(db), ME, today)), amounts: AMOUNTS });
    const before = await on("2026-12-18");
    const after = await on("2026-12-19");
    expect(findWash(before, "2026-12-18", "case", "2026-12-18")).toMatchObject({ state: "open", pillows: 1, points: 2 });
    expect(findWash(after, "2026-12-19", "case", "2026-12-18")).toMatchObject({ state: "open", pillows: 1, points: 2, lastOpenOn: "2027-01-14" });
    expect(findWash(after, "2026-12-19", "sheets", "2026-12-18")).toMatchObject({ state: "open", pillows: 1, points: 1 });
    expect(upcomingWash(after, "2026-12-19", "whole")?.dueOn).toBe("2027-10-22");
  });

  it("keeps a Sleeper's pillow in the 18 Dec washes when that Sleeper's pillow is delivered here on 19 Dec", async () => {
    const db = onRecordDb({
      migrated_customers: [MIGRATED],
      customer_sleepers: [{ id: "s-mum", customer_id: ME, name: "Mum", created_at: "2026-10-01T04:00:00Z" }],
      customer_pillows: [
        { customer_id: ME, sleeper_id: null, linked_at: "2026-12-01T03:00:00Z" },
        { customer_id: ME, sleeper_id: "s-mum", linked_at: "2026-12-01T03:00:00Z" },
      ],
      ...deliveredHere("2026-12-19T02:00:00Z", { sleeperId: "s-mum" }),
    });
    const on = async (today: string) => ({ ...(await loadCareState(admin(db), ME, today)), amounts: AMOUNTS });
    expect(findWash(await on("2026-12-18"), "2026-12-18", "sheets", "2026-12-18")).toMatchObject({ state: "open", pillows: 2, points: 2 });
    expect(findWash(await on("2026-12-19"), "2026-12-19", "sheets", "2026-12-18")).toMatchObject({ state: "open", pillows: 2, points: 2 });
    expect(await starts(db, "2026-12-19")).toEqual([
      ["imported", "2026-10-20", "s-mum", "o-9"],
      ["imported", "2026-10-20", null, null],
    ]);
  });

  it("does not count a pillow on record from a date still ahead", async () => {
    expect(await starts(onRecordDb({ customer_fittings: [] }), "2026-11-30")).toEqual([]);
  });
});

describe("a wash day changed on a date", () => {
  const nov = account({ pillows: [AUG] });

  it("never reopens a wash that had moved on: Friday's November case, moved on by 18 Dec, stays shut on Saturday", () => {
    expect(findWash(nov, "2026-12-18", "case", "2026-11-20")?.state).toBe("moved_on");
    const saturday = { ...nov, washDay: 6 as WashDay, washDaySetOn: "2026-12-18" };
    expect(findWash(saturday, "2026-12-18", "case", "2026-11-21")).toMatchObject({ state: "moved_on", points: 0 });
    expect(openWashes(saturday, "2026-12-18")).toEqual([]);
    expect(findWash({ ...saturday, washDaySetOn: null }, "2026-12-18", "case", "2026-11-21")?.state).toBe("open");
  });

  it("keeps a wash ticked before the change done, and opens the new day's washes as usual", () => {
    const saturday = { ...nov, washDay: 6 as WashDay, washDaySetOn: "2026-12-18", ticks: [tick("sheets", "2026-12-11")] };
    expect(washDates(saturday, "2026-12-19", "2026-12-01", "2026-12-31").map(brief)).toEqual([
      "2026-12-11 sheets done",
      "2026-12-19 sheets open",
      "2026-12-19 case open",
      "2026-12-26 sheets ahead",
    ]);
  });
});

describe("washesClosedBy: the washes open now that a new wash day would close", () => {
  const nov = account({ pillows: [AUG] });

  it("closes this week's cover sheets and December's pillow cases when Wednesday's dates are already past", () => {
    expect(washesClosedBy(nov, "2026-12-19", 3)).toEqual([
      { task: "sheets", dueOn: "2026-12-18", points: 1 },
      { task: "case", dueOn: "2026-12-18", points: 2 },
    ]);
    expect(washesClosedBy(nov, "2026-12-19", 1)).toEqual([{ task: "sheets", dueOn: "2026-12-18", points: 1 }]);
  });

  it("closes the whole wash inside its 35-day window: Fri 20 Aug 2027, changed to Thursday on 1 Sep", () => {
    expect(openWashes(nov, "2027-09-01").map(brief)).toEqual(["2027-08-20 case open", "2027-08-20 whole open", "2027-08-27 sheets open"]);
    expect(washesClosedBy(nov, "2027-09-01", 4)).toEqual([
      { task: "case", dueOn: "2027-08-20", points: 2 },
      { task: "whole", dueOn: "2027-08-20", points: 5 },
      { task: "sheets", dueOn: "2027-08-27", points: 1 },
    ]);
  });

  it("closes nothing when the new day's dates for those washes are today or still ahead, or the day stays", () => {
    expect(washesClosedBy(nov, "2026-12-19", 6)).toEqual([]);
    expect(washesClosedBy(nov, "2026-12-19", 7)).toEqual([]);
    expect(washesClosedBy(nov, "2026-12-19", 5)).toEqual([]);
    const wednesday = { ...nov, washDay: 3 as WashDay };
    expect(openWashes(wednesday, "2027-08-19").map(brief)).toEqual(["2027-08-18 sheets open", "2027-08-18 case open", "2027-08-18 whole open"]);
    expect(washesClosedBy(wednesday, "2027-08-19", 5)).toEqual([]);
  });

  it("says what each pays for the account: the amount for every pillow due, and nothing with Points off", () => {
    expect(washesClosedBy(account({ pillows: [AUG, NOV] }), "2026-12-19", 3).map((w) => w.points)).toEqual([2, 4]);
    expect(washesClosedBy({ ...nov, amounts: { sheets: 0, case: 0, whole: 0 } }, "2026-12-19", 3)).toEqual([
      { task: "sheets", dueOn: "2026-12-18", points: 0 },
      { task: "case", dueOn: "2026-12-18", points: 0 },
    ]);
  });

  it("never names a wash already ticked", () => {
    expect(washesClosedBy({ ...nov, ticks: [tick("case", "2026-12-18")] }, "2026-12-19", 3)).toEqual([{ task: "sheets", dueOn: "2026-12-18", points: 1 }]);
  });
});
