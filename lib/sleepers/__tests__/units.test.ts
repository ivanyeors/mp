import { describe, expect, it } from "vitest";
import { askedUnits, unnamedLine, unnamedSummary, type AnswerRow, type HeldLine } from "../units";
import { profileCards, settleProfile } from "../profile";
import type { OwnPillowView } from "@/lib/customer-pillow/view";

const line = (id: string, over: Partial<HeldLine> = {}): HeldLine => ({
  orderId: `o-${id}`,
  orderItemId: id,
  productType: "pillow",
  title: "Custom Mpillow L premium",
  quantity: 1,
  returnedQuantity: 0,
  ...over,
});
const row = (id: string, unit: number, over: Partial<AnswerRow> = {}): AnswerRow => ({
  order_item_id: id,
  unit,
  sleeper_id: null,
  answered_by: "customer",
  removed_at: null,
  ...over,
});
const MUM = { id: "s-mum", name: "Mum" };

describe("askedUnits", () => {
  it("marks a unit paid only when its answer row holds a ledger entry, removed or not", () => {
    const [paid, open, removed] = askedUnits(
      [line("a", { quantity: 3 })],
      [
        row("a", 1, { points_ledger_id: "pts-1" }),
        row("a", 2),
        row("a", 3, { points_ledger_id: "pts-3", removed_at: "2026-12-10T00:00:00Z" }),
      ],
      [],
    );
    expect([paid!.pointsPaid, open!.pointsPaid, removed!.pointsPaid]).toEqual([true, false, true]);
    expect(askedUnits([line("b")], [], [])[0]!.pointsPaid).toBe(false);
  });


  it("asks once per unit still held", () => {
    expect(askedUnits([line("a", { quantity: 2 })], [], []).map((u) => [u.unit, u.of])).toEqual([
      [1, 2],
      [2, 2],
    ]);
    expect(askedUnits([line("a", { quantity: "2", returnedQuantity: "1" })], [], []).map((u) => u.unit)).toEqual([1]);
    expect(askedUnits([line("a", { returnedQuantity: 1 })], [], [])).toEqual([]);
  });

  it("drops the highest-numbered answer when a unit is returned", () => {
    const units = askedUnits(
      [line("a", { quantity: 2, returnedQuantity: 1 })],
      [row("a", 1), row("a", 2, { sleeper_id: "s-mum" })],
      [MUM],
    );
    expect(units).toEqual([expect.objectContaining({ unit: 1, saved: { sleeperId: null, name: null } })]);
  });

  it("only the Customer's own Save counts as saved; Staff's and the configurator's are suggestions", () => {
    const [staff, result, own] = askedUnits(
      [line("a"), line("b"), line("c")],
      [row("a", 1, { sleeper_id: "s-mum", answered_by: "staff" }), row("b", 1, { answered_by: "result" }), row("c", 1)],
      [MUM],
    );
    expect(staff).toMatchObject({ saved: null, suggested: { sleeperId: "s-mum", name: "Mum" }, heldBy: "s-mum" });
    expect(result).toMatchObject({ saved: null, suggested: { sleeperId: null } });
    expect(own).toMatchObject({ saved: { sleeperId: null }, suggested: null });
  });

  it("a removed answer is unanswered to the Customer, neither saved nor suggested, and held by the buyer", () => {
    const [u] = askedUnits([line("a")], [row("a", 1, { sleeper_id: "s-mum", removed_at: "2026-12-10T00:00:00Z" })], [MUM]);
    expect(u).toMatchObject({ saved: null, suggested: null, heldBy: null, pointsPaid: false });
  });
});

describe("unnamedSummary", () => {
  const orders = [
    { id: "o-a", orderNumber: "MP-1", paidAt: "2026-10-01T00:00:00Z" },
    { id: "o-b", orderNumber: "MP-2", paidAt: "2026-11-01T00:00:00Z" },
    { id: "o-c", orderNumber: "MP-3", paidAt: "2026-12-01T00:00:00Z" },
  ];
  it("counts pillows and bolsters still without the Customer's Save, and links the latest such order", () => {
    const units = askedUnits(
      [line("a", { quantity: 2 }), line("b", { productType: "bolster" }), line("c")],
      [row("a", 2, { answered_by: "staff" }), row("c", 1)],
      [],
    );
    expect(unnamedSummary(units, orders)).toEqual({ pillows: 2, bolsters: 1, firstOrderNumber: "MP-2" });
  });
  it("is nothing when every unit is saved", () => {
    expect(unnamedSummary(askedUnits([line("c")], [row("c", 1)], []), orders)).toBeNull();
  });
  it("reads as a sentence", () => {
    expect(unnamedLine({ pillows: 1, bolsters: 0 })).toBe("1 pillow still needs a name. Tell us who it is for.");
    expect(unnamedLine({ pillows: 2, bolsters: 1 })).toBe("2 pillows and 1 bolster still need a name. Tell us who each one is for.");
  });
});

describe("profileCards", () => {
  it("lists each bolster under the person it is for, a removed one under the buyer, and skips people with nothing", () => {
    const units = askedUnits(
      [line("b1", { productType: "bolster", title: "Mbolster" }), line("b2", { productType: "bolster", title: "Mbolster" })],
      [row("b1", 1, { sleeper_id: "s-mum" }), row("b2", 1, { sleeper_id: "s-mum", removed_at: "2026-12-10T00:00:00Z" })],
      [MUM],
    );
    const cards = profileCards(
      [
        { sleeper: null, pillow: null },
        { sleeper: MUM, pillow: null },
        { sleeper: { id: "s-dad", name: "Dad" }, pillow: null },
      ],
      units,
      [{ id: "o-b1", orderNumber: "MP-9", paidAt: "2026-12-01T00:00:00Z" }],
    );
    expect(cards).toEqual([
      { key: "buyer", name: null, pillow: null, bolsters: [{ key: "b2#1", title: "Mbolster", orderNumber: null }] },
      { key: "s-mum", name: "Mum", pillow: null, bolsters: [{ key: "b1#1", title: "Mbolster", orderNumber: "MP-9" }] },
    ]);
  });
});

describe("settleProfile", () => {
  const pillow = { source: "order", size: "M" } as unknown as OwnPillowView;
  it("keeps the pillow cards when the units read fails, with no note", async () => {
    const read = await settleProfile(Promise.resolve([{ sleeper: null, pillow }]), Promise.reject(new Error("db down")));
    expect(read).toEqual({ cards: [{ key: "buyer", name: null, pillow, bolsters: [] }], unnamed: null });
  });
  it("keeps the note when the pillow read fails", async () => {
    const units = askedUnits([line("a")], [], []);
    const read = await settleProfile(Promise.reject(new Error("db down")), Promise.resolve({
      units,
      orders: [{ id: "o-a", orderNumber: "MP-1", paidAt: "2026-10-01T00:00:00Z" }],
    }));
    expect(read).toEqual({ cards: [], unnamed: { pillows: 1, bolsters: 0, firstOrderNumber: "MP-1" } });
  });
});
