import { beforeEach, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { loadCustomerPillow } from "../load";
import { loadOwnPillow } from "../own";
import golden from "./parity.golden.json";
import { baseDb, buyHere, CUSTOMER, fitting, link, PARITY_SCENARIOS, resultId } from "./parity-fixture";

let db: FakeDb;
const admin = () => fakeSupabaseAdmin(db) as unknown as SupabaseClient;
const MUM = { id: "s-mum", customer_id: CUSTOMER, name: "Mum", created_at: "2026-12-01T00:00:00.000Z" };
const answer = (itemId: string, unit: number, sleeperId: string | null, removedAt: string | null = null) => ({
  order_item_id: itemId,
  unit,
  sleeper_id: sleeperId,
  answered_by: "customer",
  removed_at: removedAt,
});

async function read(audience: "staff" | "customer" = "staff", fittings = [fitting]) {
  const r = await loadCustomerPillow(admin(), CUSTOMER, fittings, audience);
  if (!r.ok) throw new Error(r.error);
  return r.pillows;
}

beforeEach(() => {
  db = baseDb();
  db.customer_sleepers!.push(MUM);
});

describe("a pillow for me and one for Mum", () => {
  beforeEach(() => {
    buyHere(db, "1001", "2026-10-20T04:00:00.000Z");
    buyHere(db, "1002", "2026-11-10T04:00:00.000Z");
    db.order_item_sleepers!.push(answer("i-1001", 1, null), answer("i-1002", 1, MUM.id));
  });

  it("are two pillows on record, each drawn from its own order line, the buyer's first", async () => {
    const pillows = await read();
    expect(pillows).toHaveLength(2);
    expect(pillows[0]).toMatchObject({ sleeper: null, source: "order", order: { orderNumber: "MP-1001" }, ownership: "bought_here" });
    expect(pillows[1]).toMatchObject({
      sleeper: { id: MUM.id, name: "Mum" },
      source: "order",
      order: { orderNumber: "MP-1002" },
      ownership: "bought_here",
      onProfile: true,
    });
  });

  it("gives Mum no fitting of the buyer's", async () => {
    const [buyer, mum] = await read();
    expect(buyer.fitting?.id).toBe("f-1");
    expect(mum.fitting).toBeNull();
  });

  it("puts a fitting Staff assigned to Mum on her pillow, not the buyer's", async () => {
    db.customer_fittings!.push({ id: "f-1", customer_id: CUSTOMER, sleeper_id: MUM.id });
    const [buyer, mum] = await read();
    expect(buyer.fitting).toBeNull();
    expect(mum.fitting?.id).toBe("f-1");
  });
});

describe("Staff links", () => {
  it("a link for Mum does not replace the buyer's pillow", async () => {
    buyHere(db, "1001", "2026-10-20T04:00:00.000Z");
    link(db, { sleeper_id: MUM.id, pillow_size: "S", filling_template_id: 74 });
    const [buyer, mum] = await read();
    expect(buyer).toMatchObject({ source: "order", link: null, order: { orderNumber: "MP-1001" } });
    expect(mum).toMatchObject({ source: "linked", size: "S", template: { id: 74 }, ownership: "linked" });
  });

  it("the buyer's link does not replace Mum's pillow", async () => {
    buyHere(db, "1002", "2026-11-10T04:00:00.000Z");
    db.order_item_sleepers!.push(answer("i-1002", 1, MUM.id));
    link(db, { sleeper_id: null });
    const [buyer, mum] = await read();
    expect(buyer).toMatchObject({ source: "linked", size: "XL", order: null });
    expect(mum).toMatchObject({ source: "order", link: null, order: { orderNumber: "MP-1002" } });
  });
});

describe("a returned line", () => {
  it("is nobody's pillow, the buyer's or Mum's", async () => {
    buyHere(db, "1002", "2026-11-10T04:00:00.000Z", { quantity: 2, returned_quantity: 2 });
    db.order_item_sleepers!.push(answer("i-1002", 1, null), answer("i-1002", 2, MUM.id));
    const pillows = await read("staff", []);
    expect(pillows.map((p) => [p.source, p.order, p.ownership])).toEqual([
      ["none", null, null],
      ["none", null, null],
    ]);
  });
});

describe("an answer the Customer removed (owner, 2026-12-15)", () => {
  beforeEach(() => {
    buyHere(db, "1002", "2026-11-10T04:00:00.000Z");
    db.order_item_sleepers!.push(answer("i-1002", 1, MUM.id, "2026-12-15T02:00:00.000Z"));
  });

  it("is still Mum's pillow for Staff", async () => {
    const [buyer, mum] = await read("staff", []);
    expect(buyer).toMatchObject({ source: "none", order: null });
    expect(mum).toMatchObject({ source: "order", order: { orderNumber: "MP-1002" } });
  });

  it("is the buyer's pillow in the Customer's own view", async () => {
    const [buyer, mum] = await read("customer", []);
    expect(buyer).toMatchObject({ source: "order", order: { orderNumber: "MP-1002" } });
    expect(mum).toMatchObject({ source: "none", order: null });
    expect((await loadOwnPillow(admin(), CUSTOMER, []))?.orderNumber).toBe("MP-1002");
  });
});

describe("a pillow whose Result says it is for someone else, with no answer row", () => {
  beforeEach(() => {
    buyHere(db, "1001", "2026-10-20T04:00:00.000Z");
    buyHere(db, "1002", "2026-11-10T04:00:00.000Z");
    db.mp_config_responses!.push({ id: resultId("1002"), data: { name: "", pillowFor: "other" } });
  });

  it.each(["staff", "customer"] as const)("is on nobody's card (%s)", async (audience) => {
    const pillows = await read(audience, []);
    expect(pillows.map((p) => p.order?.orderNumber ?? null)).toEqual(["MP-1001", null]);
  });

  it("follows its row once answered", async () => {
    db.order_item_sleepers!.push(answer("i-1002", 1, MUM.id));
    const pillows = await read("staff", []);
    expect(pillows.map((p) => p.order?.orderNumber ?? null)).toEqual(["MP-1001", "MP-1002"]);
  });
});

describe("a Customer with no Sleepers and no answers", () => {
  const plain = (v: unknown) => JSON.parse(JSON.stringify(v)) as unknown;
  const before = golden as Record<string, { staff: Record<string, unknown>; own: unknown }>;

  it.each(PARITY_SCENARIOS.map((s) => [s.name, s] as const))("reads as before the change: %s", async (name, scenario) => {
    db = scenario.db();
    scenario.backfill?.(db);
    const r = await loadCustomerPillow(admin(), CUSTOMER, scenario.fittings, "staff");
    if (!r.ok) throw new Error(r.error);
    const [buyer, ...others] = r.pillows;
    expect(plain(buyer)).toEqual({ ...before[name]!.staff, sleeper: null });
    expect(others.map((o) => o.sleeper?.name)).toEqual(scenario.backfill ? ["Robin"] : []);
    expect(plain(await loadOwnPillow(admin(), CUSTOMER, scenario.fittings))).toEqual(before[name]!.own);
  });

  it("covers every scenario the golden file holds", () => {
    expect(PARITY_SCENARIOS.map((s) => s.name).sort()).toEqual(Object.keys(before).sort());
  });
});
