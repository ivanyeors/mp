import { describe, expect, it } from "vitest";

import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import type { SupabaseClient } from "@supabase/supabase-js";

import { careCalendarIcs } from "@/lib/account-home/care-ics";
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

  it("hides a whole wash on Fri 4 Dec 2026 294 days after the whole wash ticked on Fri 13 Feb 2026, and offers it 301 days after one ticked on Fri 6 Feb 2026", () => {
    const twoPillows = { pillows: [{ arrivedOn: "2025-12-02" }, { arrivedOn: "2025-12-02" }] };
    const near = account({ ...twoPillows, ticks: [tick("whole", "2026-02-13", 2)] });
    expect(findWash(near, "2026-12-04", "whole", "2026-12-04")).toBeNull();
    expect(washDates(near, "2026-12-04", "2026-11-01", "2027-01-31").filter((w) => w.task === "whole")).toEqual([]);
    expect(upcomingWash(near, "2026-12-04", "whole")).toMatchObject({ dueOn: "2027-12-03", pillows: 2, points: 10 });
    const far = account({ ...twoPillows, ticks: [tick("whole", "2026-02-06", 2)] });
    expect(findWash(far, "2026-12-04", "whole", "2026-12-04")).toMatchObject({ state: "open", pillows: 2, points: 10 });
  });

  it("hides the whole wash of Fri 4 Dec 2026 294 days before the whole wash ticked on Fri 24 Sep 2027, and shows it 301 days before one ticked on Fri 1 Oct 2027", () => {
    const pillow = { pillows: [{ arrivedOn: "2025-12-02" }] };
    const near = account({ ...pillow, ticks: [tick("whole", "2027-09-24")] });
    expect(washDates(near, "2027-10-08", "2026-11-01", "2028-01-31").filter((w) => w.task === "whole").map(brief)).toEqual(["2027-09-24 whole done"]);
    const far = account({ ...pillow, ticks: [tick("whole", "2027-10-01")] });
    expect(washDates(far, "2027-10-08", "2026-11-01", "2028-01-31").filter((w) => w.task === "whole").map(brief)).toEqual([
      "2026-12-04 whole moved_on",
      "2027-10-01 whole done",
    ]);
  });

  it("offers a whole wash exactly 300 days after the one ticked on Fri 4 Dec 2026 (Thu 30 Sep 2027) and hides one 299 days after (Wed 29 Sep 2027)", () => {
    const moved = account({ pillows: [{ arrivedOn: "2025-09-29" }], ticks: [tick("whole", "2026-12-04")], washDaySetOn: "2027-01-01" });
    const thursday = { ...moved, washDay: 4 as const };
    expect(findWash(thursday, "2027-09-30", "whole", "2027-09-30")).toMatchObject({ state: "open", pillows: 1, points: 5 });
    expect(upcomingWash(thursday, "2027-09-29", "whole")).toMatchObject({ dueOn: "2027-09-30", points: 5 });
    const wednesday = { ...moved, washDay: 3 as const };
    expect(findWash(wednesday, "2027-09-29", "whole", "2027-09-29")).toBeNull();
    expect(openWashes(wednesday, "2027-09-29").filter((w) => w.task === "whole")).toEqual([]);
    expect(upcomingWash(wednesday, "2027-09-29", "whole")).toMatchObject({ dueOn: "2028-10-04", points: 5 });
  });

  it("offers and pays the whole wash on every anniversary: 364 or 371 days apart, 359 across a change of wash day", () => {
    let input = account({ pillows: [{ arrivedOn: "2025-12-02" }] });
    const paid: string[] = [];
    for (let year = 0; year < 5; year++) {
      if (year === 3) input = { ...input, washDay: 7, washDaySetOn: "2029-01-01" };
      const next = upcomingWash(input, paid.at(-1) ?? "2026-01-01", "whole")!;
      expect(findWash(input, next.dueOn, "whole", next.dueOn)).toMatchObject({ state: "open", pillows: 1, points: 5 });
      input = { ...input, ticks: [...input.ticks, tick("whole", next.dueOn)] };
      paid.push(next.dueOn);
    }
    expect(paid).toEqual(["2026-12-04", "2027-12-03", "2028-12-08", "2029-12-02", "2030-12-08"]);
    expect(paid.slice(1).map((d, i) => (Date.parse(d) - Date.parse(paid[i]!)) / 86_400_000)).toEqual([364, 371, 359, 371]);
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

const deliveredHere = (deliveredAt: string, over: { sleeperId?: string } = {}) => ({
  customer_purchase_lines: [{ customer_id: ME, product_type: "pillow", tier: "premium", order_id: "o-9", order_item_id: "i-9", paid_at: "2026-11-30T04:00:00Z" }],
  order_items: [{ id: "i-9", quantity: 1, returned_quantity: 0 }],
  orders: [{ id: "o-9", customer_id: ME, delivered_at: deliveredAt }],
  order_item_sleepers: over.sleeperId ? [{ order_item_id: "i-9", unit: 1, sleeper_id: over.sleeperId, removed_at: null }] : [],
});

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

  it("on an account with Shopify orders the account holder starts on the import date; a Sleeper first kept here, from their own fitting", async () => {
    const db = onRecordDb({
      migrated_customers: [MIGRATED],
      customer_sleepers: [{ id: "s-dad", customer_id: ME, name: "Dad", created_at: "2024-11-20T04:00:00Z" }],
      customer_fittings: [{ id: "f-3", customer_id: ME, sleeper_id: "s-dad", fitted_at: "2024-12-03T03:00:00Z" }],
    });
    expect(await starts(db)).toEqual([
      ["fitted", "2024-12-03", "s-dad", null],
      ["imported", "2026-10-20", null, null],
    ]);
    const input = { ...(await loadCareState(admin(db), ME, "2026-12-18")), amounts: AMOUNTS };
    expect(openWashes(input, "2026-12-18").map(brief)).toEqual(["2026-12-04 whole open", "2026-12-18 sheets open", "2026-12-18 case open"]);
    expect(upcomingWash(input, "2026-12-18", "whole")?.dueOn).toBe("2027-12-03");
  });

  it("starts Dad, linked after a fitting on 15 Mar 2027 on an account with Shopify orders, on 15 Mar 2027, not the import date", async () => {
    const db = onRecordDb({
      migrated_customers: [MIGRATED],
      customer_sleepers: [{ id: "s-dad", customer_id: ME, name: "Dad", created_at: "2027-03-15T04:00:00Z" }],
      customer_pillows: [
        { customer_id: ME, sleeper_id: null, linked_at: "2026-12-01T03:00:00Z" },
        { customer_id: ME, sleeper_id: "s-dad", linked_at: "2027-03-16T03:00:00Z" },
      ],
      customer_fittings: [{ id: "f-5", customer_id: ME, sleeper_id: "s-dad", fitted_at: "2027-03-15T03:00:00Z" }],
    });
    expect(await starts(db, "2027-03-20")).toEqual([
      ["imported", "2026-10-20", null, null],
      ["fitted", "2027-03-15", "s-dad", null],
    ]);
    const input = { ...(await loadCareState(admin(db), ME, "2027-03-20")), amounts: AMOUNTS };
    expect(findWash(input, "2027-03-20", "case", "2027-03-19")).toMatchObject({ state: "open", pillows: 2, points: 4 });
    expect(findWash(input, "2027-03-20", "sheets", "2027-03-12")).toMatchObject({ pillows: 1 });
  });

  it("counts a person once, from the earlier of the pillow delivered here and the pillow on record", async () => {
    const db = onRecordDb({ migrated_customers: [MIGRATED], ...deliveredHere("2026-12-04T04:00:00Z") });
    expect(await starts(db)).toEqual([["imported", "2026-10-20", null, "o-9"]]);
    expect((await loadCareState(admin(db), ME, "2026-12-18")).pillows[0]).toMatchObject({ tier: "premium", deliveredOn: "2026-12-04" });
    expect(await starts(db, "2026-12-03")).toEqual([["imported", "2026-10-20", null, null]]);
    const earlier = onRecordDb({ customer_fittings: [], customer_pillows: [{ customer_id: ME, sleeper_id: null, linked_at: "2026-12-10T03:00:00Z" }], ...deliveredHere("2026-12-04T04:00:00Z") });
    expect(await starts(earlier)).toEqual([["delivered", "2026-12-04", null, "o-9"]]);
    expect(earlier.care_starts!.map((r) => [r.order_item_id ?? null, r.starts_on, r.source])).toEqual([
      [null, "2026-12-10", "linked"],
      ["i-9", "2026-12-04", "delivered"],
    ]);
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
      ["imported", "2026-10-20", null, null],
      ["linked", "2026-12-01", "s-mum", "o-9"],
    ]);
  });

  it("does not count a pillow on record from a date still ahead", async () => {
    expect(await starts(onRecordDb({ customer_fittings: [] }), "2026-11-30")).toEqual([]);
  });
});

type Call = [string, unknown[]];

function sharedReadsLikeNext(client: SupabaseClient): SupabaseClient {
  const answered = new Map<string, PromiseLike<unknown>>();
  const isRead = (calls: Call[]) => calls.some(([m]) => m === "select") && !calls.some(([m]) => ["insert", "upsert", "update", "delete", "abortSignal"].includes(m));
  const chain = (target: object, calls: Call[]): object =>
    new Proxy(target, {
      get(t, prop) {
        const value = Reflect.get(t, prop) as unknown;
        if (prop === "then" && isRead(calls)) {
          const key = JSON.stringify(calls);
          if (!answered.has(key)) answered.set(key, Promise.resolve(t as PromiseLike<unknown>));
          const shared = answered.get(key)!;
          return (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) => shared.then(ok, fail);
        }
        if (typeof value !== "function" || prop === "then") return value;
        return (...args: unknown[]) => chain((value as (...a: unknown[]) => object).apply(t, args), [...calls, [String(prop), args]]);
      },
    });
  return new Proxy(client, {
    get: (t, prop) => (prop === "from" ? (table: string) => chain(t.from(table), [["from", [table]]]) : Reflect.get(t, prop)),
  });
}

describe("loadCareState keeps each person's start once, and nothing Staff or a later pillow do moves it", () => {
  const kept = (db: FakeDb) => (db.care_starts ?? []).map((r) => [r.sleeper_id, r.order_item_id ?? null, r.unit ?? null, r.starts_on, r.source]);
  const byWhom = (input: { pillows: { orderItemId: string | null; person: { sleeperId: string | null } | null; start: string; arrivedOn: string }[] }) =>
    input.pillows.map((p) => [p.orderItemId, p.person?.sleeperId ?? null, p.start, p.arrivedOn]);
  const care = async (db: FakeDb, today: string) => ({ ...(await loadCareState(admin(db), ME, today)), amounts: AMOUNTS });

  it("keeps Mum's 2 Nov link when Staff save her re-adjustment on 19 Dec: the 18 Dec case still pays for 2 pillows", async () => {
    const db = onRecordDb({
      customer_fittings: [],
      customer_sleepers: [{ id: "s-mum", customer_id: ME, name: "Mum", created_at: "2026-10-01T04:00:00Z" }],
      customer_pillows: [{ customer_id: ME, sleeper_id: "s-mum", linked_at: "2026-11-02T03:00:00Z" }],
      customer_purchase_lines: [{ customer_id: ME, product_type: "pillow", tier: "premium", order_id: "o-9", order_item_id: "i-9", paid_at: "2026-11-14T04:00:00Z" }],
      order_items: [{ id: "i-9", quantity: 1, returned_quantity: 0 }],
      orders: [{ id: "o-9", customer_id: ME, delivered_at: "2026-11-20T04:00:00Z" }],
    });
    const on = async (today: string) => ({ ...(await loadCareState(admin(db), ME, today)), amounts: AMOUNTS });
    expect(findWash(await on("2026-12-18"), "2026-12-18", "case", "2026-12-18")).toMatchObject({ state: "open", pillows: 2, points: 4 });
    db.customer_pillows![0]!.linked_at = "2026-12-19T02:00:00Z";
    expect(findWash(await on("2026-12-19"), "2026-12-19", "case", "2026-12-18")).toMatchObject({ state: "open", pillows: 2, points: 4 });
    expect(await starts(db, "2026-12-19")).toEqual([
      ["linked", "2026-11-02", "s-mum", null],
      ["delivered", "2026-11-20", null, "o-9"],
    ]);
  });

  const shopifyEraPillow = (ticked: boolean): FakeDb =>
    onRecordDb({
      migrated_customers: [{ ...MIGRATED, imported_at: "2025-10-19T17:00:00Z" }],
      customer_pillows: [],
      customer_fittings: [],
      customer_sleepers: [{ id: "s-mum", customer_id: ME, name: "Mum", created_at: "2025-11-01T04:00:00Z" }],
      customer_purchase_lines: [{ customer_id: ME, product_type: "pillow", tier: "basic", order_id: "o-9", order_item_id: "i-9", paid_at: "2025-11-30T04:00:00Z" }],
      order_items: [{ id: "i-9", quantity: 1, returned_quantity: 0 }],
      orders: [{ id: "o-9", customer_id: ME, delivered_at: "2025-12-04T04:00:00Z" }],
      order_item_sleepers: [],
      care_ticks: ticked ? [{ customer_id: ME, task: "whole", due_on: "2026-12-04", pillows: 1 }] : [],
      points_ledger: ticked ? [{ customer_id: ME, kind: "care_done", activity_key: "whole:2026-12-04", points: 5 }] : [],
    });

  it("moves a Shopify-era holder's pillow of 4 Dec 2025 back once to the 20 Oct 2025 import date when Staff record a fitting on 18 Dec 2026: an unticked 4 Dec whole wash closes, a ticked one stays paid", async () => {
    for (const ticked of [false, true]) {
      const db = shopifyEraPillow(ticked);
      const before = await care(db, "2026-12-18");
      expect(findWash(before, "2026-12-18", "whole", "2026-12-04")).toMatchObject(ticked ? { state: "done", points: 5 } : { state: "open", pillows: 1, points: 5 });
      db.customer_fittings = [{ id: "f-9", customer_id: ME, sleeper_id: null, fitted_at: "2026-12-18T05:00:00Z" }];
      const after = await care(db, "2026-12-18");
      expect(byWhom(after)).toEqual([["i-9", null, "imported", "2025-10-20"]]);
      expect(findWash(after, "2026-12-18", "whole", "2026-12-04")).toEqual(ticked ? expect.objectContaining({ state: "done", points: 5 }) : null);
      expect(openWashes(after, "2026-12-18").filter((w) => w.task === "whole")).toEqual([]);
      expect(upcomingWash(after, "2026-12-18", "whole")).toMatchObject({ dueOn: "2027-10-22", pillows: 1, points: 5 });
      db.customer_pillows = [{ customer_id: ME, sleeper_id: null, linked_at: "2026-12-19T02:00:00Z" }];
      db.customer_fittings.push({ id: "f-10", customer_id: ME, sleeper_id: null, fitted_at: "2026-12-19T03:00:00Z" });
      expect(byWhom(await care(db, "2026-12-19"))).toEqual([["i-9", null, "imported", "2025-10-20"]]);
      expect(kept(db)).toEqual([
        [null, "i-9", 1, "2025-12-04", "delivered"],
        [null, null, null, "2025-10-20", "imported"],
      ]);
    }
  });

  it("leaves the start alone when Staff edit or delete the fitting it came from", async () => {
    const db = onRecordDb();
    expect(await starts(db)).toEqual([["fitted", "2026-10-01", null, null]]);
    db.customer_fittings![1]!.fitted_at = "2026-12-15T03:00:00Z";
    db.customer_fittings!.splice(0, 1);
    expect(await starts(db)).toEqual([["fitted", "2026-10-01", null, null]]);
    db.customer_fittings = [];
    expect(await starts(db)).toEqual([["fitted", "2026-10-01", null, null]]);
    expect(upcomingWash({ ...(await loadCareState(admin(db), ME, "2026-12-18")), amounts: AMOUNTS }, "2026-12-18", "whole")?.dueOn).toBe("2027-10-01");
  });

  const twoPillows = (): FakeDb => ({
    customers: [{ id: ME, wash_day: 5 }],
    customer_sleepers: [{ id: "s-mum", customer_id: ME, name: "Mum", created_at: "2026-08-01T04:00:00Z" }],
    customer_purchase_lines: [
      { customer_id: ME, product_type: "pillow", tier: "premium", order_id: "o-1", order_item_id: "i-1", paid_at: "2026-08-12T04:00:00Z" },
      { customer_id: ME, product_type: "pillow", tier: "basic", order_id: "o-2", order_item_id: "i-2", paid_at: "2026-12-10T04:00:00Z" },
    ],
    order_items: [
      { id: "i-1", quantity: 1, returned_quantity: 0 },
      { id: "i-2", quantity: 1, returned_quantity: 0 },
    ],
    orders: [
      { id: "o-1", customer_id: ME, delivered_at: "2026-08-18T04:00:00Z" },
      { id: "o-2", customer_id: ME, delivered_at: "2026-12-16T04:00:00Z" },
    ],
    order_item_sleepers: [],
  });
  const answerMum = (db: FakeDb) => db.order_item_sleepers!.push({ order_item_id: "i-1", unit: 1, sleeper_id: "s-mum", removed_at: null });

  it("never lends the holder's kept start to a later pillow: P1 named Mum's on 17 Dec leaves P2 from its own delivery, paying 3, not 6", async () => {
    for (const seenOn16Dec of [true, false]) {
      const db = twoPillows();
      await loadCareState(admin(db), ME, "2026-12-15");
      if (seenOn16Dec) await loadCareState(admin(db), ME, "2026-12-16");
      answerMum(db);
      const input = await care(db, "2026-12-17");
      expect(input.pillows.map((p) => [p.orderItemId, p.person?.sleeperId ?? null, p.arrivedOn])).toEqual([
        ["i-1", "s-mum", "2026-08-18"],
        ["i-2", null, "2026-12-16"],
      ]);
      const sheets = findWash(input, "2026-12-17", "sheets", "2026-12-11");
      const cases = findWash(input, "2026-12-17", "case", "2026-11-20");
      expect([sheets, cases]).toMatchObject([
        { state: "open", pillows: 1, points: 1 },
        { state: "open", pillows: 1, points: 2 },
      ]);
    }
  });

  it("starts P2's whole wash on the first Friday on or after 16 Dec 2027 when P1 is returned", async () => {
    const db = twoPillows();
    await loadCareState(admin(db), ME, "2026-12-15");
    await loadCareState(admin(db), ME, "2026-12-16");
    db.order_items![0]!.returned_quantity = 1;
    const input = await care(db, "2026-12-17");
    expect(input.pillows.map((p) => [p.orderItemId, p.arrivedOn])).toEqual([["i-2", "2026-12-16"]]);
    expect(upcomingWash(input, "2026-12-17", "whole")?.dueOn).toBe("2027-12-17");
  });

  it("moves the holder's pillow of 4 Dec 2025 back to the import date when Staff record a fitting dated 1 Nov 2025 on 18 Dec 2026, and the next whole wash comes on Fri 22 Oct 2027, once", async () => {
    for (const ticked of [false, true]) {
      const db = shopifyEraPillow(ticked);
      const before = await care(db, "2026-12-18");
      db.customer_fittings = [{ id: "f-9", customer_id: ME, sleeper_id: null, fitted_at: "2025-11-01T03:00:00Z" }];
      const after = await care(db, "2026-12-18");
      expect(byWhom(before)).toEqual([["i-9", null, "delivered", "2025-12-04"]]);
      expect(byWhom(after)).toEqual([["i-9", null, "imported", "2025-10-20"]]);
      expect(washDates(after, "2026-12-18", "2026-11-01", "2027-10-21").filter((w) => w.task === "whole").map(brief)).toEqual(
        ticked ? ["2026-12-04 whole done"] : [],
      );
      expect(washDates(after, "2026-12-18", "2027-10-22", "2028-12-31").filter((w) => w.task === "whole").map((w) => w.dueOn)).toEqual(["2027-10-22", "2028-10-20"]);
      expect(findWash(after, "2026-12-18", "sheets", "2026-12-18")).toEqual(findWash(before, "2026-12-18", "sheets", "2026-12-18"));
      expect(findWash(after, "2026-12-18", "case", "2026-12-18")).toEqual(findWash(before, "2026-12-18", "case", "2026-12-18"));
    }
  });

  it("starts Mum's pillow on her 1 Nov fitting when it is delivered on 20 Nov and named hers on 25 Nov, as before it came", async () => {
    const db: FakeDb = {
      customers: [{ id: ME, wash_day: 5 }],
      customer_sleepers: [{ id: "s-mum", customer_id: ME, name: "Mum", created_at: "2026-10-01T04:00:00Z" }],
      customer_pillows: [{ customer_id: ME, sleeper_id: "s-mum", linked_at: "2026-11-01T05:00:00Z" }],
      customer_fittings: [{ id: "f-m", customer_id: ME, sleeper_id: "s-mum", fitted_at: "2026-11-01T03:00:00Z" }],
      customer_purchase_lines: [{ customer_id: ME, product_type: "pillow", tier: "premium", order_id: "o-5", order_item_id: "i-5", paid_at: "2026-11-14T04:00:00Z" }],
      order_items: [{ id: "i-5", quantity: 1, returned_quantity: 0 }],
      orders: [{ id: "o-5", customer_id: ME, delivered_at: "2026-11-20T04:00:00Z" }],
      order_item_sleepers: [],
    };
    expect(await starts(db, "2026-11-01")).toEqual([["fitted", "2026-11-01", "s-mum", null]]);
    expect(await starts(db, "2026-11-21")).toEqual([
      ["fitted", "2026-11-01", "s-mum", null],
      ["delivered", "2026-11-20", null, "o-5"],
    ]);
    db.order_item_sleepers!.push({ order_item_id: "i-5", unit: 1, sleeper_id: "s-mum", removed_at: null });
    expect(await starts(db, "2026-11-25")).toEqual([["fitted", "2026-11-01", "s-mum", "o-5"]]);
  });

  const linkedAug = (db: FakeDb, mum = true): FakeDb => {
    db.customer_pillows = [
      { customer_id: ME, sleeper_id: null, linked_at: "2026-08-01T03:00:00Z" },
      ...(mum ? [{ customer_id: ME, sleeper_id: "s-mum", linked_at: "2026-09-01T03:00:00Z" }] : []),
    ];
    return db;
  };
  const novCaseDecSheets = (input: CareInput, today: string) => [
    findWash(input, today, "case", "2026-11-20"),
    findWash(input, today, "sheets", "2026-12-11"),
  ];

  it("never offers more pillows than units delivered here and people on record with no delivery here", async () => {
    const db = linkedAug(twoPillows());
    expect(byWhom(await care(db, "2026-12-16"))).toEqual([
      ["i-1", null, "linked", "2026-08-01"],
      [null, "s-mum", "linked", "2026-09-01"],
      ["i-2", null, "delivered", "2026-12-16"],
    ]);
    const onePillow = {
      "2026-12-15": ["2026-08-07 sheets", "2026-08-14 sheets", "2026-08-21 sheets", "2026-08-21 case", "2026-08-28 sheets"],
      "2026-12-16": ["2026-08-07 sheets", "2026-08-14 sheets", "2026-08-21 sheets", "2026-08-21 case", "2026-08-28 sheets"],
      "2026-12-17": ["2026-08-07 sheets", "2026-08-14 sheets"],
    };
    for (const [today, ones] of Object.entries(onePillow)) {
      if (today === "2026-12-17") answerMum(db);
      const washes = washDates(await care(db, today), today, "2026-08-01", today);
      expect(washes.filter((w) => w.pillows === 1).map((w) => `${w.dueOn} ${w.task}`)).toEqual(ones);
      expect(new Set(washes.filter((w) => w.pillows !== 1).map((w) => w.pillows))).toEqual(new Set([2]));
      expect(washes.length).toBeGreaterThan(20);
    }
  });

  it("pays 3, not 6, when P1, named for Mum on 10 Dec, is answered the holder's on 17 Dec after P2 came on 16 Dec, whether or not a page loaded before", async () => {
    for (const loads of [["2026-12-10", "2026-12-16"], []]) {
      const db = twoPillows();
      db.customer_pillows = [{ customer_id: ME, sleeper_id: null, linked_at: "2026-11-01T03:00:00Z" }];
      db.orders![0]!.delivered_at = "2026-12-10T04:00:00Z";
      db.order_item_sleepers = [{ order_item_id: "i-1", unit: 1, sleeper_id: "s-mum", removed_at: null }];
      for (const today of loads) await care(db, today);
      db.order_item_sleepers[0]!.sleeper_id = null;
      const input = await care(db, "2026-12-17");
      expect(byWhom(input)).toEqual([
        ["i-1", null, "linked", "2026-11-01"],
        ["i-2", null, "delivered", "2026-12-16"],
      ]);
      expect(novCaseDecSheets(input, "2026-12-17")).toMatchObject([
        { state: "open", pillows: 1, points: 2 },
        { state: "open", pillows: 1, points: 1 },
      ]);
    }
  });

  it("lends the holder's 1 Aug start to P2 once P1 is named Mum's on 17 Dec, the same whether or not a page loaded on 15 or 16 Dec", async () => {
    const seen = [];
    for (const loads of [["2026-12-15", "2026-12-16"], ["2026-12-15"], []]) {
      const db = linkedAug(twoPillows());
      for (const today of loads) await care(db, today);
      answerMum(db);
      const input = await care(db, "2026-12-17");
      expect(byWhom(input)).toEqual([
        ["i-2", null, "linked", "2026-08-01"],
        ["i-1", "s-mum", "delivered", "2026-08-18"],
      ]);
      expect(novCaseDecSheets(input, "2026-12-17")).toMatchObject([
        { state: "open", pillows: 2, points: 4 },
        { state: "open", pillows: 2, points: 2 },
      ]);
      expect(upcomingWash(input, "2026-12-17", "whole")).toMatchObject({ dueOn: "2027-08-06", pillows: 2, points: 10 });
      seen.push(washDates(input, "2026-12-17", "2026-08-01", "2027-12-31"));
    }
    expect(seen[1]).toEqual(seen[0]);
    expect(seen[2]).toEqual(seen[0]);
  });

  it("keeps the holder from 1 Aug on P2 when P1 is returned on 17 Dec, with Mum on record and without", async () => {
    for (const [mum, pillows] of [[true, 2], [false, 1]] as const) {
      const db = linkedAug(twoPillows(), mum);
      await care(db, "2026-12-15");
      await care(db, "2026-12-16");
      db.order_items![0]!.returned_quantity = 1;
      const input = await care(db, "2026-12-17");
      expect(byWhom(input)).toEqual([["i-2", null, "linked", "2026-08-01"], ...(mum ? [[null, "s-mum", "linked", "2026-09-01"]] : [])]);
      expect(novCaseDecSheets(input, "2026-12-17")).toMatchObject([
        { state: "open", pillows, points: 2 * pillows },
        { state: "open", pillows, points: pillows },
      ]);
      expect(upcomingWash(input, "2026-12-17", "whole")).toMatchObject({ dueOn: "2027-08-06", pillows, points: 5 * pillows });
    }
  });

  it("lends Mum's 1 Sep start to no pillow while Staff have unlinked her, and again once she is linked again", async () => {
    const db: FakeDb = {
      customers: [{ id: ME, wash_day: 5 }],
      customer_sleepers: [{ id: "s-mum", customer_id: ME, name: "Mum", created_at: "2026-08-01T04:00:00Z" }],
      customer_pillows: [{ customer_id: ME, sleeper_id: "s-mum", linked_at: "2026-09-01T03:00:00Z" }],
      customer_purchase_lines: [{ customer_id: ME, product_type: "pillow", tier: "basic", order_id: "o-9", order_item_id: "i-9", paid_at: "2026-12-10T04:00:00Z" }],
      order_items: [{ id: "i-9", quantity: 1, returned_quantity: 0 }],
      orders: [{ id: "o-9", customer_id: ME, delivered_at: "2026-12-16T04:00:00Z" }],
      order_item_sleepers: [{ order_item_id: "i-9", unit: 1, sleeper_id: "s-mum", removed_at: null }],
    };
    expect(byWhom(await care(db, "2026-09-02"))).toEqual([[null, "s-mum", "linked", "2026-09-01"]]);
    db.customer_pillows = [];
    const input = await care(db, "2026-12-17");
    expect(byWhom(input)).toEqual([["i-9", "s-mum", "delivered", "2026-12-16"]]);
    expect(novCaseDecSheets(input, "2026-12-17")).toEqual([null, null]);
    expect(upcomingWash(input, "2026-12-17", "whole")).toMatchObject({ dueOn: "2027-12-17", pillows: 1 });
    db.customer_pillows = [{ customer_id: ME, sleeper_id: "s-mum", linked_at: "2026-12-18T03:00:00Z" }];
    expect(byWhom(await care(db, "2026-12-18"))).toEqual([["i-9", "s-mum", "linked", "2026-09-01"]]);
  });

  it("lends a start to the same one of two pillows delivered the same day, whatever order they are read in", async () => {
    const sameDay = (reversed: boolean): FakeDb => {
      const lines = [
        { customer_id: ME, product_type: "pillow", tier: "basic", order_id: "o-a", order_item_id: "i-a", paid_at: "2026-08-12T04:00:00Z" },
        { customer_id: ME, product_type: "pillow", tier: "basic", order_id: "o-b", order_item_id: "i-b", paid_at: "2026-08-12T04:00:00Z" },
      ];
      const items = [
        { id: "i-a", quantity: 1, returned_quantity: 0 },
        { id: "i-b", quantity: 1, returned_quantity: 0 },
      ];
      const orders = [
        { id: "o-a", customer_id: ME, delivered_at: "2026-08-18T04:00:00Z" },
        { id: "o-b", customer_id: ME, delivered_at: "2026-08-18T05:00:00Z" },
      ];
      const order = <T,>(rows: T[]) => (reversed ? [...rows].reverse() : rows);
      return {
        customers: [{ id: ME, wash_day: 5 }],
        customer_pillows: [{ customer_id: ME, sleeper_id: null, linked_at: "2026-08-01T03:00:00Z" }],
        customer_purchase_lines: order(lines),
        order_items: order(items),
        orders: order(orders),
        order_item_sleepers: [],
      };
    };
    for (const reversed of [false, true]) {
      expect(byWhom(await care(sameDay(reversed), "2026-12-17"))).toEqual([
        ["i-a", null, "linked", "2026-08-01"],
        ["i-b", null, "delivered", "2026-08-18"],
      ]);
    }
  });

  const earliestStart = (input: { pillows: { arrivedOn: string }[] }) => input.pillows.map((p) => p.arrivedOn).sort()[0];
  const answer = (db: FakeDb, item: string, sleeperId: string | null) => {
    const row = db.order_item_sleepers!.find((a) => a.order_item_id === item);
    if (row) row.sleeper_id = sleeperId;
    else db.order_item_sleepers!.push({ order_item_id: item, unit: 1, sleeper_id: sleeperId, removed_at: null });
  };

  it("never offers a Shopify-era account's whole wash twice in a year when a pillow is renamed: 20 Oct 2025 stays the earliest start", async () => {
    const db = shopifyEraPillow(false);
    await care(db, "2026-12-18");
    db.customer_fittings = [{ id: "f-9", customer_id: ME, sleeper_id: null, fitted_at: "2026-12-18T05:00:00Z" }];
    expect(earliestStart(await care(db, "2026-12-18"))).toBe("2025-10-20");
    answer(db, "i-9", "s-mum");
    const named = await care(db, "2026-12-19");
    expect(byWhom(named)).toEqual([
      [null, null, "imported", "2025-10-20"],
      ["i-9", "s-mum", "delivered", "2025-12-04"],
    ]);
    expect(upcomingWash(named, "2026-12-19", "whole")).toMatchObject({ dueOn: "2027-10-22", pillows: 2, points: 10 });
    db.care_ticks!.push({ customer_id: ME, task: "whole", due_on: "2027-10-22", pillows: 2 });
    db.points_ledger!.push({ customer_id: ME, kind: "care_done", activity_key: "whole:2027-10-22", points: 10 });
    answer(db, "i-9", null);
    const mine = await care(db, "2027-10-25");
    expect(byWhom(mine)).toEqual([["i-9", null, "imported", "2025-10-20"]]);
    expect(earliestStart(mine)).toBe("2025-10-20");
    expect(washDates(mine, "2027-10-25", "2027-10-01", "2028-10-31").filter((w) => w.task === "whole").map(brief)).toEqual([
      "2027-10-22 whole done",
      "2028-10-20 whole ahead",
    ]);
    expect(openWashes(mine, "2027-10-25").filter((w) => w.task === "whole")).toEqual([]);
  });

  const fittedOct = (): FakeDb => {
    const db = twoPillows();
    db.customer_fittings = [{ id: "f-1", customer_id: ME, sleeper_id: null, fitted_at: "2026-10-01T03:00:00Z" }];
    db.orders![0]!.delivered_at = "2027-02-01T04:00:00Z";
    db.orders![1]!.delivered_at = "2027-04-01T04:00:00Z";
    return db;
  };

  it("keeps the whole wash on Fri 1 Oct 2027 whichever way P1 is answered, and when P1 is returned, for a holder fitted 1 Oct 2026 and linked 10 Mar 2027", async () => {
    const db = fittedOct();
    await care(db, "2027-02-02");
    db.customer_pillows = [{ customer_id: ME, sleeper_id: null, linked_at: "2027-03-10T03:00:00Z" }];
    await care(db, "2027-03-10");
    await care(db, "2027-04-02");
    const whole = async () => upcomingWash(await care(db, "2027-04-05"), "2027-04-05", "whole");
    expect(byWhom(await care(db, "2027-04-05"))).toEqual([
      ["i-1", null, "fitted", "2026-10-01"],
      ["i-2", null, "delivered", "2027-04-01"],
    ]);
    expect(await whole()).toMatchObject({ dueOn: "2027-10-01", pillows: 2, points: 10 });
    answer(db, "i-1", "s-mum");
    expect(byWhom(await care(db, "2027-04-05"))).toEqual([
      ["i-2", null, "fitted", "2026-10-01"],
      ["i-1", "s-mum", "delivered", "2027-02-01"],
    ]);
    expect(await whole()).toMatchObject({ dueOn: "2027-10-01", pillows: 2, points: 10 });
    answer(db, "i-1", null);
    expect(await whole()).toMatchObject({ dueOn: "2027-10-01", pillows: 2, points: 10 });
    db.order_items![0]!.returned_quantity = 1;
    expect(byWhom(await care(db, "2027-04-05"))).toEqual([["i-2", null, "fitted", "2026-10-01"]]);
    expect(await whole()).toMatchObject({ dueOn: "2027-10-01", pillows: 1, points: 5 });
  });

  it("lends the 1 Oct 2026 fitting to P1, delivered Tue 2 Mar 2027 and linked Thu 4 Mar, whether or not a page loaded on 3 Mar", async () => {
    for (const loadedOn3Mar of [true, false]) {
      const db = fittedOct();
      db.orders = [db.orders![0]!];
      db.orders[0]!.delivered_at = "2027-03-02T04:00:00Z";
      db.customer_purchase_lines = [db.customer_purchase_lines![0]!];
      if (loadedOn3Mar) await care(db, "2027-03-03");
      db.customer_pillows = [{ customer_id: ME, sleeper_id: null, linked_at: "2027-03-04T03:00:00Z" }];
      const input = await care(db, "2027-03-04");
      expect(byWhom(input)).toEqual([["i-1", null, "fitted", "2026-10-01"]]);
      expect([findWash(input, "2027-03-04", "sheets", "2027-02-26"), findWash(input, "2027-03-04", "case", "2027-02-19")]).toMatchObject([
        { state: "open", pillows: 1, points: 1 },
        { state: "open", pillows: 1, points: 2 },
      ]);
      expect(upcomingWash(input, "2027-03-04", "whole")).toMatchObject({ dueOn: "2027-10-01", pillows: 1, points: 5 });
    }
  });

  it("keeps a pillow's first delivery day when Staff later move the order's delivery date later or earlier, through a new name", async () => {
    for (const [movedTo, movedOn] of [
      ["2026-12-20T04:00:00Z", "2026-12-20"],
      ["2026-12-01T04:00:00Z", "2026-12-01"],
    ]) {
      const db: FakeDb = {
        customers: [{ id: ME, wash_day: 5 }],
        customer_sleepers: [{ id: "s-mum", customer_id: ME, name: "Mum", created_at: "2026-08-01T04:00:00Z" }],
        ...deliveredHere("2026-12-10T04:00:00Z"),
      };
      expect(byWhom(await care(db, "2026-12-12"))).toEqual([["i-9", null, "delivered", "2026-12-10"]]);
      db.orders![0]!.delivered_at = movedTo;
      answer(db, "i-9", "s-mum");
      expect(byWhom(await care(db, "2026-12-15"))).toEqual([["i-9", "s-mum", "delivered", "2026-12-10"]]);
      const later = await care(db, "2026-12-21");
      expect(byWhom(later)).toEqual([["i-9", "s-mum", "delivered", "2026-12-10"]]);
      expect(later.pillows[0]).toMatchObject({ deliveredOn: movedOn });
      expect([findWash(later, "2026-12-21", "sheets", "2026-12-04"), findWash(later, "2026-12-21", "sheets", "2026-12-18")]).toMatchObject([
        null,
        { state: "open", pillows: 1, points: 1 },
      ]);
      expect(kept(db)).toEqual([[null, "i-9", 1, "2026-12-10", "delivered"]]);
    }
  });

  const tickWhole = (db: FakeDb, dueOn: string, pillows = 1) => {
    db.care_ticks = [...(db.care_ticks ?? []), { customer_id: ME, task: "whole", due_on: dueOn, pillows }];
    db.points_ledger = [...(db.points_ledger ?? []), { customer_id: ME, kind: "care_done", activity_key: `whole:${dueOn}`, points: 5 * pillows }];
  };
  const wholeWashes = (input: CareInput, today: string, from: string, to: string) =>
    washDates(input, today, from, to)
      .filter((w) => w.task === "whole")
      .map(brief);
  const openWhole = (input: CareInput, today: string) => openWashes(input, today).filter((w) => w.task === "whole");

  it("pays no second whole wash within 300 days when a re-adjustment on 7 Dec 2026 puts the holder on record from a 10 Nov 2025 fitting: Fri 13 Nov 2026 is not offered, Fri 12 Nov 2027 is", async () => {
    const db: FakeDb = {
      customers: [{ id: ME, wash_day: 5 }],
      customer_fittings: [{ id: "f-1", customer_id: ME, sleeper_id: null, fitted_at: "2025-11-10T03:00:00Z" }],
      customer_pillows: [],
      ...deliveredHere("2025-12-02T04:00:00Z"),
      care_ticks: [],
      points_ledger: [],
    };
    expect(findWash(await care(db, "2026-12-04"), "2026-12-04", "whole", "2026-12-04")).toMatchObject({ state: "open", pillows: 1, points: 5 });
    tickWhole(db, "2026-12-04");
    db.customer_pillows = [{ customer_id: ME, sleeper_id: null, linked_at: "2026-12-07T03:00:00Z" }];
    const after = await care(db, "2026-12-07");
    expect(byWhom(after)).toEqual([["i-9", null, "fitted", "2025-11-10"]]);
    expect(openWhole(after, "2026-12-07")).toEqual([]);
    expect(findWash(after, "2026-12-07", "whole", "2026-11-13")).toBeNull();
    expect(wholeWashes(after, "2026-12-07", "2026-11-01", "2028-01-31")).toEqual(["2026-12-04 whole done", "2027-11-12 whole ahead"]);
    expect(upcomingWash(after, "2026-12-07", "whole")).toMatchObject({ dueOn: "2027-11-12", pillows: 1, points: 5 });
    for (const day of [1, 2, 3, 4, 6, 7] as const) expect(washesClosedBy(after, "2026-12-07", day).filter((w) => w.task === "whole")).toEqual([]);
    expect(findWash(await care(db, "2027-11-12"), "2027-11-12", "whole", "2027-11-12")).toMatchObject({ state: "open", pillows: 1, points: 5 });
  });

  it("pays no second whole wash within 300 days when Staff back-date a new order's delivery to 10 Nov 2025 before its first load", async () => {
    const db: FakeDb = {
      customers: [{ id: ME, wash_day: 5 }],
      customer_purchase_lines: [
        { customer_id: ME, product_type: "pillow", tier: "premium", order_id: "o-1", order_item_id: "i-1", paid_at: "2025-11-25T04:00:00Z" },
        { customer_id: ME, product_type: "pillow", tier: "basic", order_id: "o-2", order_item_id: "i-2", paid_at: "2026-12-01T04:00:00Z" },
      ],
      order_items: [
        { id: "i-1", quantity: 1, returned_quantity: 0 },
        { id: "i-2", quantity: 1, returned_quantity: 0 },
      ],
      orders: [{ id: "o-1", customer_id: ME, delivered_at: "2025-12-02T04:00:00Z" }],
      order_item_sleepers: [],
      care_ticks: [],
      points_ledger: [],
    };
    expect(findWash(await care(db, "2026-12-04"), "2026-12-04", "whole", "2026-12-04")).toMatchObject({ state: "open", pillows: 1, points: 5 });
    tickWhole(db, "2026-12-04");
    db.orders!.push({ id: "o-2", customer_id: ME, delivered_at: "2025-11-10T04:00:00Z" });
    const after = await care(db, "2026-12-07");
    expect(byWhom(after)).toEqual([
      ["i-2", null, "delivered", "2025-11-10"],
      ["i-1", null, "delivered", "2025-12-02"],
    ]);
    expect(openWhole(after, "2026-12-07")).toEqual([]);
    expect(findWash(after, "2026-12-07", "whole", "2026-11-13")).toBeNull();
    expect(wholeWashes(after, "2026-12-07", "2026-11-01", "2028-01-31")).toEqual(["2026-12-04 whole done", "2027-11-12 whole ahead"]);
    expect(upcomingWash(after, "2026-12-07", "whole")).toMatchObject({ dueOn: "2027-11-12", pillows: 2, points: 10 });
  });

  it("never pays a whole wash twice within 300 days when Staff unlink Mum, link her again and unlink her again", async () => {
    const db: FakeDb = {
      customers: [{ id: ME, wash_day: 5 }],
      customer_sleepers: [{ id: "s-mum", customer_id: ME, name: "Mum", created_at: "2026-08-01T04:00:00Z" }],
      customer_pillows: [{ customer_id: ME, sleeper_id: "s-mum", linked_at: "2026-09-01T03:00:00Z" }],
      ...deliveredHere("2026-12-16T04:00:00Z", { sleeperId: "s-mum" }),
      care_ticks: [],
      points_ledger: [],
    };
    const whole = async (today: string) => wholeWashes(await care(db, today), today, "2027-09-01", "2029-01-31");
    expect(byWhom(await care(db, "2026-12-17"))).toEqual([["i-9", "s-mum", "linked", "2026-09-01"]]);
    expect(await whole("2027-09-03")).toEqual(["2027-09-03 whole open", "2028-09-01 whole ahead"]);
    tickWhole(db, "2027-09-03");
    db.customer_pillows = [];
    expect(await whole("2027-09-06")).toEqual(["2027-09-03 whole done", "2028-12-22 whole ahead"]);
    const file = careCalendarIcs(await care(db, "2027-09-06"), { customerId: ME, accountUrl: "https://www.mpillow.com/en-sg/account", now: new Date("2027-09-06T04:00:00Z") })!;
    expect(file).toContain("RRULE:FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=16,17,18,19,20,21,22;BYDAY=FR");
    expect(file).toContain("EXDATE;VALUE=DATE:20271217");
    expect(openWhole(await care(db, "2027-12-17"), "2027-12-17")).toEqual([]);
    db.customer_pillows = [{ customer_id: ME, sleeper_id: "s-mum", linked_at: "2027-09-10T03:00:00Z" }];
    expect(await whole("2027-09-10")).toEqual(["2027-09-03 whole done", "2028-09-01 whole ahead"]);
    expect(await whole("2028-09-01")).toEqual(["2027-09-03 whole done", "2028-09-01 whole open"]);
    tickWhole(db, "2028-09-01");
    db.customer_pillows = [];
    expect(await whole("2028-09-04")).toEqual(["2027-09-03 whole done", "2028-09-01 whole done"]);
    expect(openWhole(await care(db, "2028-12-22"), "2028-12-22")).toEqual([]);
  });

  it("does not offer Fri 4 Dec 2026 after the 23 Oct 2026 whole wash was ticked and Staff delete the fitting that put a Shopify-era holder on record", async () => {
    const db = shopifyEraPillow(false);
    db.customer_fittings = [{ id: "f-9", customer_id: ME, sleeper_id: null, fitted_at: "2025-11-01T03:00:00Z" }];
    const on23Oct = await care(db, "2026-10-23");
    expect(byWhom(on23Oct)).toEqual([["i-9", null, "imported", "2025-10-20"]]);
    expect(findWash(on23Oct, "2026-10-23", "whole", "2026-10-23")).toMatchObject({ state: "open", pillows: 1, points: 5 });
    tickWhole(db, "2026-10-23");
    db.customer_fittings = [];
    const on4Dec = await care(db, "2026-12-04");
    expect(byWhom(on4Dec)).toEqual([["i-9", null, "delivered", "2025-12-04"]]);
    expect(findWash(on4Dec, "2026-12-04", "whole", "2026-12-04")).toBeNull();
    expect(openWhole(on4Dec, "2026-12-04")).toEqual([]);
    expect(upcomingWash(on4Dec, "2026-12-04", "whole")).toMatchObject({ dueOn: "2027-12-10", pillows: 1, points: 5 });
  });

  it("reads back the start it has just kept in the same render, where Next shares an identical read made without a signal", async () => {
    const db = onRecordDb({ customer_pillows: [], migrated_customers: [MIGRATED] });
    const render = sharedReadsLikeNext(admin(db));
    expect((await loadCareState(render, ME, "2026-12-18")).pillows.map((p) => [p.start, p.arrivedOn, p.person])).toEqual([
      ["imported", "2026-10-20", { sleeperId: null }],
    ]);
    expect(kept(db)).toEqual([[null, null, null, "2026-10-20", "imported"]]);
  });

  it("uses a start already kept, from the backfill or an earlier read, over today's records, and lends it to the pillow delivered here", async () => {
    const db = onRecordDb({ care_starts: [{ customer_id: ME, sleeper_id: null, starts_on: "2026-10-20", source: "imported" }] });
    expect(await starts(db)).toEqual([["imported", "2026-10-20", null, null]]);
    expect(kept(db)).toEqual([[null, null, null, "2026-10-20", "imported"]]);
    Object.assign(db, deliveredHere("2026-12-04T04:00:00Z"));
    expect(await starts(db)).toEqual([["imported", "2026-10-20", null, "o-9"]]);
    expect(kept(db)).toEqual([
      [null, null, null, "2026-10-20", "imported"],
      [null, "i-9", 1, "2026-12-04", "delivered"],
    ]);
  });

  it("starts a person's pillow delivered here from the earlier of its delivery and the start kept", async () => {
    for (const [keptOn, start] of [
      ["2026-12-01", ["delivered", "2026-11-20", null, "o-9"]],
      ["2026-11-02", ["linked", "2026-11-02", null, "o-9"]],
    ] as const) {
      const db = onRecordDb({
        customer_fittings: [],
        care_starts: [{ customer_id: ME, sleeper_id: null, starts_on: keptOn, source: "linked" }],
        customer_purchase_lines: [{ customer_id: ME, product_type: "pillow", tier: "premium", order_id: "o-9", order_item_id: "i-9", paid_at: "2026-11-14T04:00:00Z" }],
        order_items: [{ id: "i-9", quantity: 1, returned_quantity: 0 }],
        orders: [{ id: "o-9", customer_id: ME, delivered_at: "2026-11-20T04:00:00Z" }],
      });
      expect(await starts(db)).toEqual([start]);
      expect(kept(db)).toEqual([
        [null, null, null, keptOn, "linked"],
        [null, "i-9", 1, "2026-11-20", "delivered"],
      ]);
    }
  });

  it("keeps each pillow's delivery once, naming no person, and drops a person who no longer holds a pillow", async () => {
    const db = careDb();
    db.customer_sleepers = [{ id: "s-mum", customer_id: CUSTOMER, name: "Mum", created_at: "2026-08-20T04:00:00Z" }];
    db.order_item_sleepers = [{ order_item_id: "i-2", unit: 1, sleeper_id: "s-mum", removed_at: null }];
    db.order_items.find((i) => i.id === "i-1")!.customization_snapshot = { result_id: "11111111-0000-4000-8000-000000000001", product_type: "pillow" };
    db.mp_config_responses = [{ id: "11111111-0000-4000-8000-000000000001", data: { pillowFor: "other" } }];
    await loadCareState(admin(db), CUSTOMER, "2026-12-18");
    await loadCareState(admin(db), CUSTOMER, "2026-12-19");
    const deliveries = [
      [null, "i-1", 1, "2026-11-20", "delivered"],
      [null, "i-1", 2, "2026-11-20", "delivered"],
      [null, "i-2", 1, "2026-08-18", "delivered"],
    ];
    expect(kept(db)).toEqual(deliveries);

    db.order_items.find((i) => i.id === "i-2")!.returned_quantity = 2;
    const state = await loadCareState(admin(db), CUSTOMER, "2026-12-19");
    expect(state.pillows.map((p) => [p.start, p.arrivedOn, p.person])).toEqual([
      ["delivered", "2026-11-20", null],
      ["delivered", "2026-11-20", null],
    ]);
    expect(kept(db)).toEqual(deliveries);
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

describe("washesClosedBy: every wash, open now or ahead, that a new wash day would close", () => {
  const nov = account({ pillows: [AUG] });

  it("closes this week's cover sheets and December's pillow cases when Wednesday's dates are already past", () => {
    expect(washesClosedBy(nov, "2026-12-19", 3)).toEqual([
      { task: "sheets", dueOn: "2026-12-18", points: 1, state: "open" },
      { task: "case", dueOn: "2026-12-18", points: 2, state: "open" },
    ]);
    expect(washesClosedBy(nov, "2026-12-19", 1)).toEqual([{ task: "sheets", dueOn: "2026-12-18", points: 1, state: "open" }]);
  });

  it("closes the whole wash inside its 35-day window: Fri 20 Aug 2027, changed to Thursday on 1 Sep", () => {
    expect(openWashes(nov, "2027-09-01").map(brief)).toEqual(["2027-08-20 case open", "2027-08-20 whole open", "2027-08-27 sheets open"]);
    expect(washesClosedBy(nov, "2027-09-01", 4)).toEqual([
      { task: "case", dueOn: "2027-08-20", points: 2, state: "open" },
      { task: "whole", dueOn: "2027-08-20", points: 5, state: "open" },
      { task: "sheets", dueOn: "2027-08-27", points: 1, state: "open" },
    ]);
  });

  it("closes the washes still ahead this round: Fri to Wed on Thu 19 Aug 2027 moves on the sheets, August's case and the 2027 whole wash", () => {
    const caughtUp = { ...nov, ticks: [tick("case", "2027-07-16"), tick("sheets", "2027-08-13")] };
    expect(openWashes(caughtUp, "2027-08-19")).toEqual([]);
    expect(washesClosedBy(caughtUp, "2027-08-19", 3)).toEqual([
      { task: "sheets", dueOn: "2027-08-20", points: 1, state: "ahead" },
      { task: "case", dueOn: "2027-08-20", points: 2, state: "ahead" },
      { task: "whole", dueOn: "2027-08-20", points: 5, state: "ahead" },
    ]);
    expect(washesClosedBy(nov, "2027-08-19", 3).map(brief)).toEqual([
      "2027-07-16 case open",
      "2027-08-13 sheets open",
      "2027-08-20 sheets ahead",
      "2027-08-20 case ahead",
      "2027-08-20 whole ahead",
    ]);
  });

  it("asks when nothing is open: Fri to Mon on Wed 16 Dec 2026 moves Fri 18 Dec's sheets to Mon 14, already past", () => {
    const caughtUp = account({ ticks: [tick("sheets", "2026-12-11")] });
    expect(openWashes(caughtUp, "2026-12-16")).toEqual([]);
    expect(washesClosedBy(caughtUp, "2026-12-16", 1)).toEqual([{ task: "sheets", dueOn: "2026-12-18", points: 1, state: "ahead" }]);
    expect(upcomingWash({ ...caughtUp, washDay: 1, washDaySetOn: "2026-12-16" }, "2026-12-16", "sheets")?.dueOn).toBe("2026-12-21");
  });

  it("leaves out a wash ahead in a later round that the new day only moves", () => {
    const caughtUp = account({ ticks: [tick("sheets", "2026-12-11")] });
    expect(washesClosedBy(caughtUp, "2026-12-16", 1)).toEqual([{ task: "sheets", dueOn: "2026-12-18", points: 1, state: "ahead" }]);
    expect(washesClosedBy(caughtUp, "2026-12-16", 7)).toEqual([]);
  });

  it("names next week's sheets when this week's tick leaves the new day's first date in its round: Fri to Mon on Sat 19 Dec", () => {
    const ticked = account({ ticks: [tick("sheets", "2026-12-18"), tick("case", "2026-12-18")] });
    expect(openWashes(ticked, "2026-12-19")).toEqual([]);
    expect(washesClosedBy(ticked, "2026-12-19", 1)).toEqual([{ task: "sheets", dueOn: "2026-12-25", points: 1, state: "ahead" }]);
    expect(upcomingWash({ ...ticked, washDay: 1, washDaySetOn: "2026-12-19" }, "2026-12-19", "sheets")?.dueOn).toBe("2026-12-28");
    expect(washesClosedBy(ticked, "2026-12-19", 4).map(brief)).toEqual(["2026-12-25 sheets ahead"]);
    expect(washesClosedBy(ticked, "2026-12-19", 6)).toEqual([]);
    expect(washesClosedBy(ticked, "2026-12-19", 7)).toEqual([]);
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
      { task: "sheets", dueOn: "2026-12-18", points: 0, state: "open" },
      { task: "case", dueOn: "2026-12-18", points: 0, state: "open" },
    ]);
  });

  it("never names a wash already ticked", () => {
    expect(washesClosedBy({ ...nov, ticks: [tick("case", "2026-12-18")] }, "2026-12-19", 3)).toEqual([
      { task: "sheets", dueOn: "2026-12-18", points: 1, state: "open" },
    ]);
  });
});
