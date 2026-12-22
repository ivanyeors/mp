import { describe, expect, it } from "vitest";
import {
  addonLinesToSave,
  cappedAddon,
  parseAddonDiscounts,
  setAddonDiscount,
  type AddonLine,
} from "@/lib/results/addon-discounts";

const msrpByItem = new Map([
  [1, 45],
  [2, 20],
]);
const nameByItem = new Map([
  [1, "Satin White"],
  [2, "Ear Comfort Pad"],
]);
const save = (sent: AddonLine[], opts: { staff: boolean; stored?: AddonLine[] }) =>
  addonLinesToSave({ sent, stored: opts.stored ?? null, staff: opts.staff, msrpByItem, nameByItem });

describe("addonLinesToSave: Staff", () => {
  it("keeps the discount Staff set", () => {
    const sent: AddonLine[] = [{ item_id: 1, quantity: 2, discount: { kind: "amount", value: 90 } }, { item_id: 2, quantity: 1 }];
    expect(save(sent, { staff: true })).toEqual({ ok: true, lines: sent });
  });

  it("refuses dollars more than the line, naming it", () => {
    const res = save([{ item_id: 1, quantity: 1, discount: { kind: "amount", value: 45.01 } }], { staff: true });
    expect(res).toEqual({
      ok: false,
      error: "Satin White comes to S$45.00, so S$45.01 can't come off it. Take less off, or use 100% to make it free.",
    });
  });

  it("refuses one item on two lines when a line has a discount", () => {
    const res = save([{ item_id: 1, quantity: 1, discount: { kind: "percent", value: 50 } }, { item_id: 1, quantity: 1 }], { staff: true });
    expect(res.ok).toBe(false);
  });
});

describe("addonLinesToSave: anyone else", () => {
  const stored: AddonLine[] = [{ item_id: 1, quantity: 2, discount: { kind: "percent", value: 100 } }];

  it("ignores a discount they send", () => {
    expect(save([{ item_id: 2, quantity: 1, discount: { kind: "percent", value: 100 } }], { staff: false, stored })).toEqual({
      ok: true,
      lines: [{ item_id: 2, quantity: 1 }],
    });
  });

  it("keeps the stored discount on a line they keep, whatever they send for it", () => {
    expect(save([{ item_id: 1, quantity: 2 }], { staff: false, stored })).toEqual({ ok: true, lines: stored });
    const partly: AddonLine[] = [{ item_id: 1, quantity: 2, discount: { kind: "percent", value: 10 } }];
    expect(save([{ item_id: 1, quantity: 2, discount: { kind: "percent", value: 90 } }], { staff: false, stored: partly })).toEqual({
      ok: true,
      lines: partly,
    });
  });

  it("cannot get it twice by sending the item twice", () => {
    expect(save([{ item_id: 1, quantity: 1 }, { item_id: 1, quantity: 1 }], { staff: false, stored })).toEqual({
      ok: true,
      lines: [{ item_id: 1, quantity: 1, discount: { kind: "percent", value: 100 } }, { item_id: 1, quantity: 1 }],
    });
  });

  it("cannot raise it by asking for more: what came off stays what Staff gave", () => {
    expect(save([{ item_id: 1, quantity: 20 }], { staff: false, stored })).toEqual({
      ok: true,
      lines: [{ item_id: 1, quantity: 20, discount: { kind: "amount", value: 90 } }],
    });
  });
});

describe("the configurator's discounts", () => {
  it("drops an item's discount and leaves the others", () => {
    const both = { 1: { kind: "percent" as const, value: 10 }, 2: { kind: "amount" as const, value: 5 } };
    expect(setAddonDiscount(both, 1, undefined)).toEqual({ 2: both[2] });
  });

  it("reads back only discounts Staff could have set", () => {
    expect(
      parseAddonDiscounts({ 1: { kind: "percent", value: 10 }, 2: { kind: "percent", value: 101 }, x: { kind: "amount", value: 5 }, 3: "10" }),
    ).toEqual({ 1: { kind: "percent", value: 10 } });
    expect(parseAddonDiscounts(null)).toEqual({});
  });

  it("shows a stored amount that no longer fits as free", () => {
    expect(cappedAddon({ msrp: 10, quantity: 1, discount: { kind: "amount", value: 12 } }).discount).toEqual({ kind: "percent", value: 100 });
  });
});
