import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  sessionCustomerId: null as string | null,
  admin: null as null | (() => object),
  partners: new Set<string>(),
  rpc: null as null | (() => Promise<{ data: unknown; error: { code: string; message: string } | null }>),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/shop/customer-addresses", () => ({ getCurrentCustomerId: () => Promise.resolve(h.sessionCustomerId) }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  const { saveAnswerRpc } = await import("@/lib/sleepers/__tests__/save-answer-rpc");
  return {
    supabaseAdmin: () => ({ ...(h.admin ? h.admin() : fakeSupabaseAdmin(h.db)), rpc: h.rpc ?? saveAnswerRpc(h.db, h.partners) }),
  };
});

const { saveWhoIsThisFor, removeWhoIsThisFor } = await import("../who-is-this-for-actions");
const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
const { loadCustomerUnits } = await import("@/lib/sleepers/load");
const { loadCustomerPillow } = await import("@/lib/customer-pillow/load");

const ME = "aaaaaaaa-0000-4000-8000-000000000001";
const OTHER = "aaaaaaaa-0000-4000-8000-000000000002";
const PAID = "2026-12-01T04:00:00.000Z";

function order(id: string, customerId: string, over: Record<string, unknown> = {}) {
  h.db.orders!.push({ id, order_number: `MP-${id}`, customer_id: customerId, paid_at: PAID, status: "delivered", ...over });
}

function line(id: string, orderId: string, customerId: string, opts: { quantity?: number; returned?: number; type?: string } = {}) {
  h.db.order_items!.push({
    id,
    order_id: orderId,
    product_title: opts.type === "bolster" ? "Mbolster" : "Custom Mpillow L premium",
    quantity: opts.quantity ?? 1,
    returned_quantity: opts.returned ?? 0,
    customization_snapshot: {
      result_id: `res-${id}`,
      product_type: opts.type ?? "pillow",
      assigned_size: "L",
      filling_template_id: 57,
      filling_template_name: "Type-12",
      filling_placements: [{ section: "center", sub_section: "middle", slot: 1, item_id: 67 }],
    },
  });
  const o = h.db.orders!.find((x) => x.id === orderId)!;
  if (o.paid_at && !["pending", "cancelled", "refunded", "payment_failed"].includes(String(o.status))) {
    h.db.customer_purchase_lines!.push({
      customer_id: customerId,
      order_id: orderId,
      order_item_id: id,
      paid_at: PAID,
      product_type: opts.type ?? "pillow",
      tier: "premium",
      size: opts.type === "bolster" ? null : "L",
    });
  }
}

const answers = () => h.db.order_item_sleepers!;
const sleepers = () => h.db.customer_sleepers!;
const admin = () => fakeSupabaseAdmin(h.db) as unknown as SupabaseClient;

beforeEach(() => {
  h.admin = null;
  h.partners = new Set();
  h.rpc = null;
  h.sessionCustomerId = ME;
  h.db = {
    customers: [{ id: ME }, { id: OTHER }],
    orders: [],
    order_items: [],
    customer_purchase_lines: [],
    customer_sleepers: [],
    order_item_sleepers: [],
    customer_pillows: [],
    customer_fittings: [],
    migrated_customers: [],
    bom_templates: [{ id: 57, name: "Type-12", key: "L", kind: "pillow", role: "filling", is_active: true }],
    bom_template_keys: [{ template_id: 57, key: "L" }],
    filling_template_placements: [],
    items: [{ id: 67, name: "6D S", subtype: "6D", size: "S", category: "filling" }],
    site_settings: [],
    points_ledger: [],
  };
  order("o1", ME);
  line("i1", "o1", ME);
});

describe("saveWhoIsThisFor: what it refuses", () => {
  it("refuses another Customer's order and writes nothing", async () => {
    order("o9", OTHER);
    line("i9", "o9", OTHER);
    const r = await saveWhoIsThisFor({ orderItemId: "i9", unit: 1, choice: { kind: "name", name: "Mum" } });
    expect(r).toEqual({ ok: false, error: "We couldn't find that pillow or bolster on your orders." });
    expect(answers()).toEqual([]);
    expect(sleepers()).toEqual([]);
  });

  it("refuses an unpaid order and writes nothing", async () => {
    order("o2", ME, { paid_at: null, status: "pending" });
    line("i2", "o2", ME);
    const r = await saveWhoIsThisFor({ orderItemId: "i2", unit: 1, choice: { kind: "me" } });
    expect(r).toEqual({ ok: false, error: "You can say who it is for once the order is paid." });
    expect(answers()).toEqual([]);
  });

  it("refuses a returned unit: a line of 2 with 1 returned takes unit 1, not unit 2", async () => {
    order("o3", ME);
    line("i3", "o3", ME, { quantity: 2, returned: 1 });
    expect(await saveWhoIsThisFor({ orderItemId: "i3", unit: 2, choice: { kind: "me" } })).toEqual({
      ok: false,
      error: "That one has been returned.",
    });
    expect(await saveWhoIsThisFor({ orderItemId: "i3", unit: 1, choice: { kind: "me" } })).toEqual({ ok: true });
    expect(answers()).toEqual([expect.objectContaining({ order_item_id: "i3", unit: 1 })]);
  });

  it("the name Me, in any case, means the buyer and adds no person", async () => {
    for (const name of ["Me", " me ", "MYSELF"]) {
      expect(await saveWhoIsThisFor({ orderItemId: "i1", unit: 1, choice: { kind: "name", name } })).toMatchObject({ ok: true });
    }
    expect(sleepers()).toEqual([]);
    expect(answers()).toEqual([expect.objectContaining({ order_item_id: "i1", unit: 1, sleeper_id: null })]);
  });

  it("refuses an empty name, and one of 81 characters", async () => {
    expect(await saveWhoIsThisFor({ orderItemId: "i1", unit: 1, choice: { kind: "name", name: "   " } })).toMatchObject({ ok: false });
    expect(await saveWhoIsThisFor({ orderItemId: "i1", unit: 1, choice: { kind: "name", name: "x".repeat(81) } })).toMatchObject({
      ok: false,
    });
    expect(answers()).toEqual([]);
    expect(sleepers()).toEqual([]);
  });

  it("refuses another Customer's person", async () => {
    sleepers().push({ id: "s-theirs", customer_id: OTHER, name: "Mum", created_at: PAID });
    const r = await saveWhoIsThisFor({ orderItemId: "i1", unit: 1, choice: { kind: "person", sleeperId: "s-theirs" } });
    expect(r).toMatchObject({ ok: false });
    expect(answers()).toEqual([]);
  });

  it("refuses when nobody is signed in", async () => {
    h.sessionCustomerId = null;
    expect(await saveWhoIsThisFor({ orderItemId: "i1", unit: 1, choice: { kind: "me" } })).toMatchObject({ ok: false });
    expect(answers()).toEqual([]);
  });

  it("refuses an accessory line", async () => {
    order("o4", ME);
    line("i4", "o4", ME, { type: "accessory" });
    expect(await saveWhoIsThisFor({ orderItemId: "i4", unit: 1, choice: { kind: "me" } })).toMatchObject({ ok: false });
  });
});

describe("saveWhoIsThisFor: what it writes", () => {
  it('"mum" and "Mum " are one person', async () => {
    order("o2", ME);
    line("i2", "o2", ME);
    await saveWhoIsThisFor({ orderItemId: "i1", unit: 1, choice: { kind: "name", name: "mum" } });
    await saveWhoIsThisFor({ orderItemId: "i2", unit: 1, choice: { kind: "name", name: "Mum " } });
    expect(sleepers()).toHaveLength(1);
    expect(sleepers()[0]).toMatchObject({ customer_id: ME, name: "mum", created_by: "customer" });
    expect(answers().map((a) => a.sleeper_id)).toEqual([sleepers()[0]!.id, sleepers()[0]!.id]);
  });

  it("stores a new name trimmed", async () => {
    await saveWhoIsThisFor({ orderItemId: "i1", unit: 1, choice: { kind: "name", name: "  Grandpa Lim " } });
    expect(sleepers()[0]).toMatchObject({ name: "Grandpa Lim" });
  });

  it("Me is a row with no person, which is not the same as no row", async () => {
    expect(answers()).toEqual([]);
    expect(await saveWhoIsThisFor({ orderItemId: "i1", unit: 1, choice: { kind: "me" } })).toEqual({ ok: true });
    expect(answers()).toEqual([
      expect.objectContaining({ order_item_id: "i1", unit: 1, sleeper_id: null, answered_by: "customer", removed_at: null }),
    ]);
  });

  it("a unit Staff named is the Customer's once they Save, on the same row", async () => {
    sleepers().push({ id: "s-mum", customer_id: ME, name: "Mum", created_at: PAID });
    answers().push({ order_item_id: "i1", unit: 1, sleeper_id: "s-mum", answered_by: "staff", answered_at: PAID, removed_at: null });
    const before = await loadCustomerUnits(admin(), ME);
    expect(before.units[0]).toMatchObject({ saved: null, suggested: { sleeperId: "s-mum", name: "Mum" } });

    await saveWhoIsThisFor({ orderItemId: "i1", unit: 1, choice: { kind: "person", sleeperId: "s-mum" } });
    expect(answers()).toEqual([expect.objectContaining({ sleeper_id: "s-mum", answered_by: "customer" })]);
    expect((await loadCustomerUnits(admin(), ME)).units[0]).toMatchObject({ saved: { sleeperId: "s-mum" }, suggested: null });
  });
});

describe("removeWhoIsThisFor", () => {
  it("keeps the last saved person on the row, shows the unit unanswered to the Customer, and Staff still see it as theirs", async () => {
    await saveWhoIsThisFor({ orderItemId: "i1", unit: 1, choice: { kind: "name", name: "Mum" } });
    const mum = sleepers()[0]!.id as string;
    expect(await removeWhoIsThisFor({ orderItemId: "i1", unit: 1 })).toEqual({ ok: true });

    expect(answers()).toEqual([expect.objectContaining({ sleeper_id: mum, answered_by: "customer", removed_at: expect.any(String) })]);
    expect((await loadCustomerUnits(admin(), ME)).units[0]).toMatchObject({ saved: null, suggested: null, heldBy: null });

    const staff = await loadCustomerPillow(admin(), ME, [], "staff");
    expect(staff.ok && staff.pillows.map((p) => [p.sleeper?.name ?? "buyer", p.source])).toEqual([
      ["buyer", "none"],
      ["Mum", "order"],
    ]);
    const own = await loadCustomerPillow(admin(), ME, [], "customer");
    expect(own.ok && own.pillows.map((p) => [p.sleeper?.name ?? "buyer", p.source])).toEqual([
      ["buyer", "order"],
      ["Mum", "none"],
    ]);
  });

  it("saving again clears removed_at", async () => {
    await saveWhoIsThisFor({ orderItemId: "i1", unit: 1, choice: { kind: "name", name: "Mum" } });
    await removeWhoIsThisFor({ orderItemId: "i1", unit: 1 });
    await saveWhoIsThisFor({ orderItemId: "i1", unit: 1, choice: { kind: "name", name: "mum" } });
    expect(answers()).toEqual([expect.objectContaining({ removed_at: null, answered_by: "customer" })]);
    expect((await loadCustomerUnits(admin(), ME)).units[0]).toMatchObject({ saved: { name: "Mum" } });
  });

  it("refuses another Customer's unit and leaves their answer alone", async () => {
    order("o9", OTHER);
    line("i9", "o9", OTHER);
    answers().push({ order_item_id: "i9", unit: 1, sleeper_id: null, answered_by: "customer", answered_at: PAID, removed_at: null });
    expect(await removeWhoIsThisFor({ orderItemId: "i9", unit: 1 })).toMatchObject({ ok: false });
    expect(answers()[0]).toMatchObject({ removed_at: null });
  });
});

describe("the Customer page reads the answer with no Staff step", () => {
  it("a pillow the Customer said is for Mum is Mum's on the Staff read", async () => {
    await saveWhoIsThisFor({ orderItemId: "i1", unit: 1, choice: { kind: "name", name: "Mum" } });
    const staff = await loadCustomerPillow(admin(), ME, [], "staff");
    expect(staff.ok && staff.pillows[1]).toMatchObject({ sleeper: { name: "Mum" }, source: "order", ownership: "bought_here" });
    expect(staff.ok && staff.pillows[0]).toMatchObject({ sleeper: null, source: "none" });
  });
});

describe("a line of quantity 2", () => {
  it("asks twice, and after one unit is returned asks once", async () => {
    order("o5", ME);
    line("i5", "o5", ME, { quantity: 2 });
    const asked = async () => (await loadCustomerUnits(admin(), ME, "o5")).units.map((u) => [u.unit, u.of]);
    expect(await asked()).toEqual([
      [1, 2],
      [2, 2],
    ]);
    h.db.order_items!.find((i) => i.id === "i5")!.returned_quantity = 1;
    expect(await asked()).toEqual([[1, 1]]);
  });
});

describe("more refusals", () => {
  it.each([
    ["paid then cancelled", { status: "cancelled" }],
    ["refunded", { status: "refunded" }],
  ])("refuses an order %s, though it was paid", async (_, over) => {
    order("o6", ME);
    line("i6", "o6", ME);
    Object.assign(h.db.orders!.find((o) => o.id === "o6")!, over);
    expect(await saveWhoIsThisFor({ orderItemId: "i6", unit: 1, choice: { kind: "me" } })).toEqual({
      ok: false,
      error: "You can say who it is for once the order is paid.",
    });
    expect(answers()).toEqual([]);
  });

  it("refuses a unit above the quantity with nothing returned, and unit 0", async () => {
    order("o7", ME);
    line("i7", "o7", ME, { quantity: 2 });
    expect(await saveWhoIsThisFor({ orderItemId: "i7", unit: 3, choice: { kind: "me" } })).toEqual({
      ok: false,
      error: "That one has been returned.",
    });
    expect(await saveWhoIsThisFor({ orderItemId: "i7", unit: 0, choice: { kind: "me" } })).toMatchObject({ ok: false });
    expect(await removeWhoIsThisFor({ orderItemId: "i7", unit: 0 })).toMatchObject({ ok: false });
    expect(answers()).toEqual([]);
  });

  it("Remove leaves an answer Staff wrote that the Customer never saved", async () => {
    sleepers().push({ id: "s-dad", customer_id: ME, name: "Dad", created_at: PAID });
    answers().push({ order_item_id: "i1", unit: 1, sleeper_id: "s-dad", answered_by: "staff", answered_at: PAID, removed_at: null });
    const before = { ...answers()[0] };
    expect(await removeWhoIsThisFor({ orderItemId: "i1", unit: 1 })).toEqual({ ok: true });
    expect(answers()).toEqual([before]);
  });
});

function raceOnFirstInsert(table: string, other: () => void) {
  let raced = false;
  return () => {
    const real = fakeSupabaseAdmin(h.db);
    return {
      from(t: string) {
        const q = real.from(t);
        if (t !== table || raced) return q;
        return {
          ...q,
          insert: () => {
            raced = true;
            other();
            const fail = { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" } };
            const chain = {
              select: () => chain,
              single: () => Promise.resolve(fail),
              then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(fail).then(res, rej),
            };
            return chain;
          },
        };
      },
    };
  };
}

describe("two Saves at once", () => {
  it("a new name another request just created is reused, not created twice", async () => {
    h.admin = raceOnFirstInsert("customer_sleepers", () =>
      sleepers().push({ id: "s-raced", customer_id: ME, name: "Mum", created_by: "customer", created_at: PAID }),
    );
    expect(await saveWhoIsThisFor({ orderItemId: "i1", unit: 1, choice: { kind: "name", name: "mum" } })).toEqual({ ok: true });
    expect(sleepers().map((s) => s.id)).toEqual(["s-raced"]);
    expect(answers()).toEqual([expect.objectContaining({ sleeper_id: "s-raced", answered_by: "customer" })]);
  });

  it("an answer row another request just inserted is updated, not left as theirs", async () => {
    h.admin = raceOnFirstInsert("order_item_sleepers", () =>
      answers().push({ order_item_id: "i1", unit: 1, sleeper_id: null, answered_by: "customer", answered_at: PAID, removed_at: null }),
    );
    sleepers().push({ id: "s-mum", customer_id: ME, name: "Mum", created_at: PAID });
    expect(await saveWhoIsThisFor({ orderItemId: "i1", unit: 1, choice: { kind: "person", sleeperId: "s-mum" } })).toEqual({
      ok: true,
    });
    expect(answers()).toEqual([expect.objectContaining({ sleeper_id: "s-mum", answered_by: "customer", removed_at: null })]);
  });
});

describe("points for naming a pillow or bolster (PRD-sleepers 05)", () => {
  const named = () => h.db.points_ledger!.filter((l) => l.kind === "pillow_named");
  const on = (amount?: string) => {
    h.db.site_settings!.push({ key: "points_enabled", value: "true" });
    if (amount !== undefined) h.db.site_settings!.push({ key: "points_name_pillow", value: amount });
  };

  it("the first Save of a unit pays 10 and says so; saving it again, changing it, or removing and saving pays nothing", async () => {
    on();
    expect(await saveWhoIsThisFor({ orderItemId: "i1", unit: 1, choice: { kind: "name", name: "Mum" } })).toEqual({ ok: true, points: 10 });
    expect(await saveWhoIsThisFor({ orderItemId: "i1", unit: 1, choice: { kind: "name", name: "Mum" } })).toEqual({ ok: true });
    expect(await saveWhoIsThisFor({ orderItemId: "i1", unit: 1, choice: { kind: "me" } })).toEqual({ ok: true });
    await removeWhoIsThisFor({ orderItemId: "i1", unit: 1 });
    expect(answers()[0]).toMatchObject({ points_ledger_id: expect.any(String), removed_at: expect.any(String) });
    expect(await saveWhoIsThisFor({ orderItemId: "i1", unit: 1, choice: { kind: "me" } })).toEqual({ ok: true });
    expect(named()).toEqual([expect.objectContaining({ customer_id: ME, points: 10, note: "Order MP-o1" })]);
  });

  it("Me earns the same as a name, at the saved amount", async () => {
    on("25");
    expect(await saveWhoIsThisFor({ orderItemId: "i1", unit: 1, choice: { kind: "me" } })).toEqual({ ok: true, points: 25 });
  });

  it("a unit Staff named first pays on the Customer's first Save, once", async () => {
    on();
    sleepers().push({ id: "s-mum", customer_id: ME, name: "Mum", created_at: PAID });
    answers().push({ order_item_id: "i1", unit: 1, sleeper_id: "s-mum", answered_by: "staff", answered_at: PAID, removed_at: null });
    expect(await saveWhoIsThisFor({ orderItemId: "i1", unit: 1, choice: { kind: "person", sleeperId: "s-mum" } })).toEqual({
      ok: true,
      points: 10,
    });
    expect(await saveWhoIsThisFor({ orderItemId: "i1", unit: 1, choice: { kind: "person", sleeperId: "s-mum" } })).toEqual({ ok: true });
    expect(named()).toHaveLength(1);
  });

  it("pays nothing while Points are off, to a partner, or on a partner's self-purchase, but still saves", async () => {
    expect(await saveWhoIsThisFor({ orderItemId: "i1", unit: 1, choice: { kind: "me" } })).toEqual({ ok: true });
    h.partners = new Set([ME]);
    on();
    order("o2", ME);
    line("i2", "o2", ME);
    expect(await saveWhoIsThisFor({ orderItemId: "i2", unit: 1, choice: { kind: "me" } })).toEqual({ ok: true });
    h.partners = new Set();
    order("o3", ME, { self_purchase_partner_id: "p1" });
    line("i3", "o3", ME);
    expect(await saveWhoIsThisFor({ orderItemId: "i3", unit: 1, choice: { kind: "me" } })).toEqual({ ok: true });
    expect(named()).toEqual([]);
    expect(answers()).toHaveLength(3);
  });

  it("an RPC refusal is a failed Save, not a silent one", async () => {
    on();
    h.rpc = () => Promise.resolve({ data: null, error: { code: "23514", message: "check_violation" } });
    expect(await saveWhoIsThisFor({ orderItemId: "i1", unit: 1, choice: { kind: "me" } })).toMatchObject({ ok: false });
    expect(named()).toEqual([]);
  });
});
