import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeDb, type FakeDb } from "./fake-db";

const h = vi.hoisted(() => ({
  permissions: new Set<string>(),
  audit: vi.fn(),
  db: null as unknown as FakeDb,
}));

vi.mock("@/lib/auth/admin", () => ({
  requireAdmin: vi.fn(async (p: string) =>
    h.permissions.has(p) ? null : new Response(JSON.stringify({ error: "You don't have permission to change this" }), { status: 403 }),
  ),
  getAdminContext: vi.fn(async () => ({ memberId: "m1", userId: "u1", email: "staff@mpillow.com", permissions: h.permissions })),
}));
vi.mock("@/lib/auth/audit", () => ({ recordAdminAction: h.audit }));
vi.mock("@/lib/staff/working-as", () => ({ actingProfile: vi.fn(async () => ({ id: "profile-1", name: "Sophie" })) }));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => h.db }));
vi.mock("@/lib/customer-pillow/staff-server", async (original) => ({
  ...(await original<typeof import("@/lib/customer-pillow/staff-server")>()),
  staffPeopleResponse: vi.fn(async () => Response.json({ ok: true, people: { pillows: [], units: [], fittingSleepers: {} } })),
}));

const pillowRoute = await import("../../pillow/route");
const readjustRoute = await import("../../pillow/readjust/route");
const sleeperRoute = await import("../[sleeperId]/route");
const unitsRoute = await import("../units/route");
const fittingsRoute = await import("../fittings/route");
const namesRoute = await import("../route");

const CUSTOMER = "5a1d3c2e-7b4f-4e6a-9c8d-0f1e2d3c4b5a";
const OTHER = "6b2e4d3f-8c5a-4f7b-8d9e-1a2b3c4d5e6f";
const ANA = "11111111-1111-4111-8111-111111111111";
const BEN = "22222222-2222-4222-8222-222222222222";
const STRANGER = "33333333-3333-4333-8333-333333333333";
const LINE = "44444444-4444-4444-8444-444444444444";
const FITTING = "55555555-5555-4555-8555-555555555555";

const buyerLink = {
  customer_id: CUSTOMER,
  sleeper_id: null,
  pillow_size: "L",
  filling_template_id: 512,
  filling_placements: null,
  linked_at: "2026-12-01T00:00:00.000Z",
};

function seed() {
  h.db = fakeDb({
    customers: [{ id: CUSTOMER }, { id: OTHER }],
    customer_sleepers: [
      { id: ANA, customer_id: CUSTOMER, name: "Ana" },
      { id: BEN, customer_id: CUSTOMER, name: "Ben" },
      { id: STRANGER, customer_id: OTHER, name: "Stranger" },
    ],
    customer_pillows: [{ ...buyerLink }],
    bom_templates: [{ id: 512, role: "filling", kind: "pillow", is_active: true }],
    customer_purchase_lines: [{ customer_id: CUSTOMER, order_id: "o1", order_item_id: LINE, product_type: "pillow", paid_at: "2026-11-01" }],
    order_items: [{ id: LINE, quantity: 2, returned_quantity: 0 }],
    order_item_sleepers: [],
    customer_fittings: [{ id: FITTING, customer_id: CUSTOMER, sleeper_id: null }],
  });
}

const json = (method: string, body?: unknown, url = "http://x") =>
  new Request(url, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { "Content-Type": "application/json" } });
const customerParams = { params: Promise.resolve({ id: CUSTOMER }) };
const sleeperParams = (sleeperId: string) => ({ params: Promise.resolve({ id: CUSTOMER, sleeperId }) });
const links = () => h.db.tables.customer_pillows;

beforeEach(() => {
  vi.clearAllMocks();
  h.permissions = new Set(["customers", "customers-edit", "customer-fittings"]);
  seed();
});

describe("Link a pillow to a person", () => {
  it("links a pillow to a Sleeper and leaves the buyer's link untouched", async () => {
    const res = await pillowRoute.PUT(json("PUT", { size: "S", fillingTemplateId: null, person: { sleeperId: ANA } }), customerParams);
    expect(res.status).toBe(200);
    expect(links()).toHaveLength(2);
    expect(links().find((l) => l.sleeper_id === null)).toEqual(buyerLink);
    expect(links().find((l) => l.sleeper_id === ANA)).toMatchObject({ customer_id: CUSTOMER, pillow_size: "S", filling_template_id: null });
    expect(h.audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "customer_pillow.link", entityId: CUSTOMER, after: expect.objectContaining({ sleeper_id: ANA }) }),
    );
  });

  it("with no person, changes the buyer's link as before", async () => {
    await pillowRoute.PUT(json("PUT", { size: "M", fillingTemplateId: 512 }), customerParams);
    expect(links()).toHaveLength(1);
    expect(links()[0]).toMatchObject({ sleeper_id: null, pillow_size: "M" });
  });

  it("refuses a Sleeper of another Customer, and writes nothing", async () => {
    const res = await pillowRoute.PUT(json("PUT", { size: "S", fillingTemplateId: null, person: { sleeperId: STRANGER } }), customerParams);
    expect(res.status).toBe(404);
    expect((await res.json()).error).toMatch(/not on this customer's account/);
    expect(links()).toEqual([buyerLink]);
    expect(h.audit).not.toHaveBeenCalled();
  });

  it("Someone new adds the name once, then links the pillow to it", async () => {
    const res = await pillowRoute.PUT(json("PUT", { size: "S", fillingTemplateId: null, person: { newName: "  Mei  " } }), customerParams);
    expect(res.status).toBe(200);
    const mei = h.db.tables.customer_sleepers.find((s) => s.name === "Mei");
    expect(mei).toMatchObject({ customer_id: CUSTOMER, created_by: "staff" });
    expect(links().find((l) => l.sleeper_id === mei?.id)).toBeTruthy();
    await pillowRoute.PUT(json("PUT", { size: "M", fillingTemplateId: null, person: { newName: "ana" } }), customerParams);
    expect(h.db.tables.customer_sleepers.filter((s) => s.customer_id === CUSTOMER)).toHaveLength(3);
    expect(links().find((l) => l.sleeper_id === ANA)).toMatchObject({ pillow_size: "M" });
  });

  it("removing a Sleeper's link leaves the buyer's", async () => {
    await pillowRoute.PUT(json("PUT", { size: "S", fillingTemplateId: null, person: { sleeperId: ANA } }), customerParams);
    const res = await pillowRoute.DELETE(json("DELETE", undefined, `http://x?sleeper=${ANA}`), customerParams);
    expect(res.status).toBe(200);
    expect(links()).toEqual([buyerLink]);
    expect((await pillowRoute.DELETE(json("DELETE", undefined, `http://x?sleeper=${STRANGER}`), customerParams)).status).toBe(404);
    expect(links()).toEqual([buyerLink]);
  });

  it("re-adjust refuses a Sleeper of another Customer", async () => {
    const res = await readjustRoute.POST(
      json("POST", {
        sleeperId: STRANGER,
        size: "L",
        fillingTemplateId: null,
        placements: [{ section: "left", sub_section: "front", slot: 1, item_id: 55 }],
      }),
      customerParams,
    );
    expect(res.status).toBe(404);
    expect(links()).toEqual([buyerLink]);
  });
});

describe("customer-fittings", () => {
  it("refuses every write without it, even with customers-edit, and writes nothing", async () => {
    h.permissions = new Set(["customers", "customers-edit"]);
    const before = structuredClone(h.db.tables);
    const answers = [
      await pillowRoute.PUT(json("PUT", { size: "S", fillingTemplateId: null, person: { sleeperId: ANA } }), customerParams),
      await pillowRoute.DELETE(json("DELETE"), customerParams),
      await readjustRoute.POST(json("POST", { sleeperId: ANA, size: "L", fillingTemplateId: null, placements: [] }), customerParams),
      await sleeperRoute.PATCH(json("PATCH", { name: "Anna" }), sleeperParams(ANA)),
      await sleeperRoute.DELETE(json("DELETE"), sleeperParams(BEN)),
      await unitsRoute.PUT(json("PUT", { orderItemId: LINE, unit: 1, person: { sleeperId: ANA } }), customerParams),
      await fittingsRoute.PUT(json("PUT", { fittingId: FITTING, person: { sleeperId: ANA } }), customerParams),
    ];
    expect(answers.map((r) => r.status)).toEqual([403, 403, 403, 403, 403, 403, 403]);
    expect(h.db.tables).toEqual(before);
    expect(h.audit).not.toHaveBeenCalled();
  });
});

describe("Whose a bought unit is", () => {
  it("Staff set it, as a Staff answer that clears a removal", async () => {
    h.db.tables.order_item_sleepers.push({ order_item_id: LINE, unit: 2, sleeper_id: BEN, answered_by: "customer", removed_at: "2026-12-10" });
    const res = await unitsRoute.PUT(json("PUT", { orderItemId: LINE, unit: 2, person: { sleeperId: ANA } }), customerParams);
    expect(res.status).toBe(200);
    expect(h.db.tables.order_item_sleepers).toEqual([
      expect.objectContaining({ order_item_id: LINE, unit: 2, sleeper_id: ANA, answered_by: "staff", removed_at: null }),
    ]);
    expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "order_item_sleeper.set" }));
  });

  it("refuses another Customer's Sleeper, another Customer's line, and a unit past the quantity", async () => {
    expect((await unitsRoute.PUT(json("PUT", { orderItemId: LINE, unit: 1, person: { sleeperId: STRANGER } }), customerParams)).status).toBe(404);
    expect(
      (await unitsRoute.PUT(json("PUT", { orderItemId: LINE, unit: 1, person: { sleeperId: ANA } }), { params: Promise.resolve({ id: OTHER }) })).status,
    ).toBe(404);
    expect((await unitsRoute.PUT(json("PUT", { orderItemId: LINE, unit: 3, person: { sleeperId: ANA } }), customerParams)).status).toBe(400);
    expect(h.db.tables.order_item_sleepers).toEqual([]);
  });
});

describe("Whose a fitting is", () => {
  it("assigns it to a Sleeper of this Customer only", async () => {
    expect((await fittingsRoute.PUT(json("PUT", { fittingId: FITTING, person: { sleeperId: STRANGER } }), customerParams)).status).toBe(404);
    expect(h.db.tables.customer_fittings[0].sleeper_id).toBeNull();
    expect((await fittingsRoute.PUT(json("PUT", { fittingId: FITTING, person: { sleeperId: ANA } }), customerParams)).status).toBe(200);
    expect(h.db.tables.customer_fittings[0].sleeper_id).toBe(ANA);
    expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "customer_fitting.assign", after: { fitting_id: FITTING, sleeper_id: ANA } }));
  });
});

describe("Rename and remove a name", () => {
  it("renames, and refuses a name already on the account", async () => {
    expect((await sleeperRoute.PATCH(json("PATCH", { name: " Anna " }), sleeperParams(ANA))).status).toBe(200);
    expect(h.db.tables.customer_sleepers.find((s) => s.id === ANA)?.name).toBe("Anna");
    const taken = await sleeperRoute.PATCH(json("PATCH", { name: "BEN" }), sleeperParams(ANA));
    expect(taken.status).toBe(409);
    expect((await sleeperRoute.PATCH(json("PATCH", { name: "x" }), sleeperParams(STRANGER))).status).toBe(404);
  });

  it("refuses to remove a Sleeper with a pillow, and says why", async () => {
    h.db.tables.order_item_sleepers.push({ order_item_id: LINE, unit: 1, sleeper_id: ANA, answered_by: "staff", removed_at: null });
    const res = await sleeperRoute.DELETE(json("DELETE"), sleeperParams(ANA));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe(
      "Ana has 1 pillow or bolster bought on record, so the name cannot be removed. Rename it, or move those to someone else first.",
    );
    expect(h.db.tables.customer_sleepers.some((s) => s.id === ANA)).toBe(true);
  });

  it("refuses to remove a Sleeper with only a linked pillow, which the database would cascade away", async () => {
    h.db.tables.customer_pillows.push({ ...buyerLink, sleeper_id: BEN });
    const res = await sleeperRoute.DELETE(json("DELETE"), sleeperParams(BEN));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/Ben has a linked pillow on record/);
    expect(links()).toHaveLength(2);
  });

  it("removes one with nothing tied, and audits it", async () => {
    const res = await sleeperRoute.DELETE(json("DELETE"), sleeperParams(BEN));
    expect(res.status).toBe(200);
    expect(h.db.tables.customer_sleepers.some((s) => s.id === BEN)).toBe(false);
    expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "customer_sleeper.remove" }));
    expect((await sleeperRoute.DELETE(json("DELETE"), sleeperParams(STRANGER))).status).toBe(404);
  });
});

describe("Removing a name with only returned units", () => {
  const answer = (unit: number, extra: Record<string, unknown> = {}) => ({
    order_item_id: LINE,
    unit,
    sleeper_id: ANA,
    answered_by: "customer",
    removed_at: null,
    ...extra,
  });

  it("does not count a returned unit, and clears its answer before removing the name", async () => {
    h.db.tables.order_items[0].returned_quantity = 1;
    h.db.tables.order_item_sleepers.push(answer(2, { points_ledger_id: null }));
    const res = await sleeperRoute.DELETE(json("DELETE"), sleeperParams(ANA));
    expect(res.status).toBe(200);
    expect(h.db.tables.order_item_sleepers).toEqual([]);
    expect(h.db.tables.customer_sleepers.some((s) => s.id === ANA)).toBe(false);
    expect(h.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "customer_sleeper.remove",
        before: expect.objectContaining({ returned_units_cleared: [{ order_item_id: LINE, unit: 2 }] }),
      }),
    );
  });

  it("still counts a unit held alongside a returned one", async () => {
    h.db.tables.order_items[0].returned_quantity = 1;
    h.db.tables.order_item_sleepers.push(answer(1), answer(2));
    const res = await sleeperRoute.DELETE(json("DELETE"), sleeperParams(ANA));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/^Ana has 1 pillow or bolster bought on record/);
    expect(h.db.tables.order_item_sleepers).toHaveLength(2);
  });

  it("keeps refusing, in plain words, when a returned unit earned points", async () => {
    h.db.tables.order_items[0].returned_quantity = 2;
    h.db.tables.order_item_sleepers.push(answer(2, { points_ledger_id: "ledger-1" }));
    const res = await sleeperRoute.DELETE(json("DELETE"), sleeperParams(ANA));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe(
      "Ana earned points on a pillow or bolster since returned, so the name stays on record. Rename it instead.",
    );
    expect(h.db.tables.order_item_sleepers).toHaveLength(1);
    expect(h.db.tables.customer_sleepers.some((s) => s.id === ANA)).toBe(true);
  });

  it("works where the points column does not exist yet", async () => {
    h.db.onSelect = (table, columns) =>
      table === "order_item_sleepers" && columns.includes("points_ledger_id")
        ? { message: "column order_item_sleepers.points_ledger_id does not exist", code: "42703" }
        : undefined;
    h.db.tables.order_items[0].returned_quantity = 1;
    h.db.tables.order_item_sleepers.push(answer(2));
    expect((await sleeperRoute.DELETE(json("DELETE"), sleeperParams(ANA))).status).toBe(200);
    expect(h.db.tables.order_item_sleepers).toEqual([]);
  });
});

describe("Races and failed writes", () => {
  it("Someone new reuses a name another request added a moment before", async () => {
    let raced = false;
    h.db.before = (op, table) => {
      if (op === "insert" && table === "customer_sleepers" && !raced) {
        raced = true;
        h.db.tables.customer_sleepers.push({ id: "99999999-9999-4999-8999-999999999999", customer_id: CUSTOMER, name: "Mei" });
      }
    };
    const res = await pillowRoute.PUT(json("PUT", { size: "S", fillingTemplateId: null, person: { newName: "mei" } }), customerParams);
    expect(res.status).toBe(200);
    expect(h.db.tables.customer_sleepers.filter((s) => String(s.name).toLowerCase() === "mei")).toHaveLength(1);
    expect(links().find((l) => l.sleeper_id === "99999999-9999-4999-8999-999999999999")).toBeTruthy();
  });

  it("a rename that loses the race to the same name is a 409, not a 500", async () => {
    h.db.before = (op, table) => {
      if (op === "update" && table === "customer_sleepers") h.db.tables.customer_sleepers.push({ id: "x", customer_id: CUSTOMER, name: "Anna" });
    };
    const res = await sleeperRoute.PATCH(json("PATCH", { name: "Anna" }), sleeperParams(ANA));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("Anna is already a name on this account.");
  });

  it("removes a name it just added when the link it was for fails", async () => {
    h.db.before = (op, table) => (op === "upsert" && table === "customer_pillows" ? { message: "boom" } : undefined);
    const res = await pillowRoute.PUT(json("PUT", { size: "S", fillingTemplateId: null, person: { newName: "Mei" } }), customerParams);
    expect(res.status).toBe(500);
    expect(h.db.tables.customer_sleepers.some((s) => s.name === "Mei")).toBe(false);
  });

  it("removes a name it just added when the unit's answer fails, and keeps a name that was already there", async () => {
    h.db.before = (op, table) => (op === "upsert" && table === "order_item_sleepers" ? { message: "boom" } : undefined);
    expect((await unitsRoute.PUT(json("PUT", { orderItemId: LINE, unit: 1, person: { newName: "Mei" } }), customerParams)).status).toBe(500);
    expect(h.db.tables.customer_sleepers.some((s) => s.name === "Mei")).toBe(false);
    expect((await unitsRoute.PUT(json("PUT", { orderItemId: LINE, unit: 1, person: { sleeperId: ANA } }), customerParams)).status).toBe(500);
    expect(h.db.tables.customer_sleepers.some((s) => s.id === ANA)).toBe(true);
  });

  it("removes a name it just added when the fitting's assignment fails", async () => {
    h.db.before = (op, table) => (op === "update" && table === "customer_fittings" ? { message: "boom" } : undefined);
    expect((await fittingsRoute.PUT(json("PUT", { fittingId: FITTING, person: { newName: "Mei" } }), customerParams)).status).toBe(500);
    expect(h.db.tables.customer_sleepers.some((s) => s.name === "Mei")).toBe(false);
  });

  it("answers 400 for an order line id that is not one", async () => {
    const res = await unitsRoute.PUT(json("PUT", { orderItemId: "nope'; drop", unit: 1, person: { sleeperId: ANA } }), customerParams);
    expect(res.status).toBe(400);
  });
});

describe("The names on an account", () => {
  it("lists the account holder's name and only this account's names", async () => {
    h.db.tables.customers[0] = { id: CUSTOMER, first_name: "Jorge", last_name: "Lim" };
    const res = await namesRoute.GET(json("GET"), customerParams);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      holder: "Jorge Lim",
      sleepers: [
        { id: ANA, name: "Ana" },
        { id: BEN, name: "Ben" },
      ],
    });
  });

  it("a holder with no name on file reads as none", async () => {
    const body = await (await namesRoute.GET(json("GET"), customerParams)).json();
    expect(body.holder).toBeNull();
  });

  it("needs customer-fittings, and an account that exists", async () => {
    h.permissions = new Set(["customers", "customers-edit"]);
    expect((await namesRoute.GET(json("GET"), customerParams)).status).toBe(403);
    h.permissions = new Set(["customers", "customers-edit", "customer-fittings"]);
    const missing = { params: Promise.resolve({ id: "77777777-7777-4777-8777-777777777777" }) };
    expect((await namesRoute.GET(json("GET"), missing)).status).toBe(404);
  });
});
