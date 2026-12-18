import { beforeEach, describe, expect, it } from "vitest";

import { fakeAftercareDb, type AftercareFakeDb } from "@/lib/aftercare/__tests__/fake-db";
import { keepOnlyTrustedPillowFor, writeResultSleepers } from "../result-sleepers";

const CUSTOMER = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const RESULT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MUM = "11111111-1111-4111-8111-111111111111";
const LINE = { orderItemId: "order-item-1", resultId: RESULT, quantity: 2 };

let db: AftercareFakeDb;

function seed(row: Record<string, unknown>) {
  db.mp_config_responses = [{ id: RESULT, ...row }];
}

const write = () =>
  writeResultSleepers(fakeAftercareDb(db) as never, { customerId: CUSTOMER, lines: [LINE] });

beforeEach(() => {
  db = {
    customer_sleepers: [{ id: MUM, customer_id: CUSTOMER, name: "Mum" }],
    order_item_sleepers: [],
    mp_config_responses: [],
  };
});

describe("whose each paid unit is, from the Result's answer", () => {
  it("an Assist-link Result's own answer is not trusted: nothing is written", async () => {
    seed({ source: "staff_assisted", data: { name: "Mum", pillowFor: "other", sleeperId: MUM } });
    expect(await write()).toBe(0);
    expect(db.order_item_sleepers).toEqual([]);
  });

  it("Staff's answer, given when they linked the Result to the account, counts on an Assist-link Result", async () => {
    seed({ source: "staff_assisted", data: { name: "Mum", pillowFor: "other", sleeperId: MUM, pillowForBy: "staff" } });
    expect(await write()).toBe(2);
    expect(db.order_item_sleepers).toEqual([
      expect.objectContaining({ order_item_id: "order-item-1", unit: 1, sleeper_id: MUM, answered_by: "result" }),
      expect.objectContaining({ order_item_id: "order-item-1", unit: 2, sleeper_id: MUM, answered_by: "result" }),
    ]);
  });

  it("a mark that is not Staff's is not trusted", async () => {
    seed({ source: "staff_assisted", data: { name: "Mum", pillowFor: "other", sleeperId: MUM, pillowForBy: "customer" } });
    expect(await write()).toBe(0);
  });

  it("an online Result's answer counts, as before", async () => {
    seed({ source: "online_customization", data: { name: "Mum", pillowFor: "other", sleeperId: MUM } });
    expect(await write()).toBe(2);
  });
});

describe("what a hold or a Staff edit may store of whose pillow it is", () => {
  const staffAnswer = { pillowFor: "other", sleeperId: MUM, pillowForBy: "staff" };
  const keep = (measurements: Record<string, unknown>, email?: string) =>
    keepOnlyTrustedPillowFor(fakeAftercareDb(db) as never, RESULT, measurements, email);

  it("a Staff edit, which keeps the Result's email, keeps Staff's answer", async () => {
    seed({ customer_email: "owner@x.test", data: { name: "Mum", ...staffAnswer } });
    expect(await keep({ name: "Mum", shoulderLength: "41" })).toEqual({ name: "Mum", shoulderLength: "41", ...staffAnswer });
  });

  it("keeps the mark of the email a Staff link gave while the email stays, and never takes one from the browser", async () => {
    seed({ customer_email: "grace@x.test", data: { name: "Mum", linkedEmail: "grace@x.test" } });
    expect(await keep({ name: "Mum", linkedEmail: "someone@x.test" }, " Grace@x.test")).toEqual({ name: "Mum", linkedEmail: "grace@x.test" });
    expect(await keep({ name: "Mum" })).toEqual({ name: "Mum", linkedEmail: "grace@x.test" });
    expect(await keep({ name: "Mum" }, "mum@x.test")).toEqual({ name: "Mum" });
    seed({ customer_email: "mum@x.test", data: { name: "Mum" } });
    expect(await keep({ name: "Mum", linkedEmail: "mum@x.test" }, "mum@x.test")).toEqual({ name: "Mum" });
  });

  it("does the same with the mark of the phone a Staff link filled in", async () => {
    seed({ customer_email: "grace@x.test", data: { name: "Mum", linkedEmail: "grace@x.test", linkedPhone: "+6591110000" } });
    expect(await keep({ name: "Mum", linkedPhone: "+6500000000" }, "grace@x.test")).toEqual({
      name: "Mum",
      linkedEmail: "grace@x.test",
      linkedPhone: "+6591110000",
    });
    expect(await keep({ name: "Mum", linkedPhone: "+6591110000" }, "mum@x.test")).toEqual({ name: "Mum" });
    seed({ customer_email: "mum@x.test", data: { name: "Mum" } });
    expect(await keep({ name: "Mum", linkedPhone: "+6591234567" }, "mum@x.test")).toEqual({ name: "Mum" });
  });

  it("with no Staff answer stored, keeps what was sent but a mark", async () => {
    seed({ customer_email: "owner@x.test", data: { name: "Mum" } });
    expect(await keep({ name: "Mum", pillowFor: "self", pillowForBy: "staff" }, "owner@x.test")).toEqual({ name: "Mum", pillowFor: "self" });
  });
});
