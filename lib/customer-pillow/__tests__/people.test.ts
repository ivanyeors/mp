import { describe, expect, it } from "vitest";
import { boughtPillows } from "../bought";
import { answeredSleeperId, pillowsByPerson, type PillowAudience, type UnitAnswer } from "../people";

const MUM = { id: "s-mum", name: "Mum" };
const KAI = { id: "s-kai", name: "Kai" };

const line = (id: string, paidAt: string) => ({ order_id: `o-${id}`, order_item_id: `i-${id}`, paid_at: paidAt, size: "M" });
const item = (id: string, quantity = 1, returned = 0) => ({
  id: `i-${id}`,
  quantity,
  returned_quantity: returned,
  customization_snapshot: { result_id: `r-${id}`, product_type: "pillow", filling_placements: [] },
});
const answer = (id: string, unit: number, sleeperId: string | null, removedAt: string | null = null): UnitAnswer => ({
  orderItemId: `i-${id}`,
  unit,
  sleeperId,
  removedAt,
});

function people(opts: {
  lines: ReturnType<typeof line>[];
  items: ReturnType<typeof item>[];
  answers?: UnitAnswer[];
  links?: { sleeper_id: string | null; pillow_size: string }[];
  fittings?: { id: string }[];
  fittingSleepers?: [string, string | null][];
  audience?: PillowAudience;
}) {
  return pillowsByPerson({
    audience: opts.audience ?? "staff",
    sleepers: [MUM, KAI],
    bought: boughtPillows(opts.lines, opts.items),
    answers: opts.answers ?? [],
    links: opts.links ?? [],
    fittings: opts.fittings ?? [],
    fittingSleepers: new Map(opts.fittingSleepers ?? []),
  });
}

const units = (p: { bought: { orderItemId: string; unit: number }[] }) => p.bought.map((b) => `${b.orderItemId}#${b.unit}`);

describe("pillowsByPerson", () => {
  it("gives the buyer first, then each Sleeper, each with their own pillows bought", () => {
    const [buyer, mum, kai] = people({
      lines: [line("1", "2026-10-01T00:00:00Z"), line("2", "2026-11-01T00:00:00Z")],
      items: [item("1"), item("2")],
      answers: [answer("1", 1, null), answer("2", 1, MUM.id)],
    });
    expect(buyer.sleeper).toBeNull();
    expect(units(buyer)).toEqual(["i-1#1"]);
    expect(mum.sleeper).toEqual(MUM);
    expect(units(mum)).toEqual(["i-2#1"]);
    expect(units(kai)).toEqual([]);
  });

  it("reads a unit with no answer as the buyer's, and splits a line of two unit by unit", () => {
    const [buyer, mum] = people({
      lines: [line("1", "2026-10-01T00:00:00Z")],
      items: [item("1", 2)],
      answers: [answer("1", 2, MUM.id)],
    });
    expect(units(buyer)).toEqual(["i-1#1"]);
    expect(units(mum)).toEqual(["i-1#2"]);
  });

  it("makes a fully returned line nobody's, and a partial return drops the highest-numbered unit", () => {
    const full = people({ lines: [line("1", "2026-10-01T00:00:00Z")], items: [item("1", 2, 2)], answers: [answer("1", 1, MUM.id)] });
    expect(full.flatMap(units)).toEqual([]);
    const [buyer, mum] = people({
      lines: [line("1", "2026-10-01T00:00:00Z")],
      items: [item("1", 2, 1)],
      answers: [answer("1", 2, MUM.id)],
    });
    expect(units(buyer)).toEqual(["i-1#1"]);
    expect(units(mum)).toEqual([]);
  });

  it("gives each person only their own Staff link: a Sleeper's never stands in for the buyer's, nor the reverse", () => {
    const both = people({
      lines: [],
      items: [],
      links: [
        { sleeper_id: MUM.id, pillow_size: "S" },
        { sleeper_id: null, pillow_size: "L" },
      ],
    });
    expect(both[0].link?.pillow_size).toBe("L");
    expect(both[1].link?.pillow_size).toBe("S");
    expect(both[2].link).toBeNull();
    const mumOnly = people({ lines: [], items: [], links: [{ sleeper_id: MUM.id, pillow_size: "S" }] });
    expect(mumOnly[0].link).toBeNull();
    const buyerOnly = people({ lines: [], items: [], links: [{ sleeper_id: null, pillow_size: "L" }] });
    expect(buyerOnly[1].link).toBeNull();
  });

  it("gives a fitting Staff assigned to a Sleeper to that Sleeper, and the rest to the buyer", () => {
    const [buyer, mum] = people({
      lines: [],
      items: [],
      fittings: [{ id: "f-1" }, { id: "f-2" }, { id: "f-3" }],
      fittingSleepers: [
        ["f-1", MUM.id],
        ["f-2", null],
      ],
    });
    expect(buyer.fittings.map((f) => f.id)).toEqual(["f-2", "f-3"]);
    expect(mum.fittings.map((f) => f.id)).toEqual(["f-1"]);
  });

  it("keeps a removed answer the Sleeper's for Staff, and the buyer's in the Customer's own view (owner, 2026-12-15)", () => {
    const input = {
      lines: [line("1", "2026-10-01T00:00:00Z")],
      items: [item("1")],
      answers: [answer("1", 1, MUM.id, "2026-12-15T00:00:00Z")],
    };
    const staff = people({ ...input, audience: "staff" });
    expect(units(staff[0])).toEqual([]);
    expect(units(staff[1])).toEqual(["i-1#1"]);
    const own = people({ ...input, audience: "customer" });
    expect(units(own[0])).toEqual(["i-1#1"]);
    expect(units(own[1])).toEqual([]);
  });
});

describe("a unit whose Result says it is for someone else, with no answer yet", () => {
  const input = { lines: [line("1", "2026-10-01T00:00:00Z")], items: [item("1", 2)] };

  it("is still listed as held, so Who is this for? can be asked about it", () => {
    expect(boughtPillows(input.lines, input.items).map((b) => `${b.orderItemId}#${b.unit}`)).toEqual(["i-1#1", "i-1#2"]);
  });

  it("is on nobody's card until answered, for Staff and for the Customer", () => {
    for (const audience of ["staff", "customer"] as const) {
      const all = pillowsByPerson({
        audience,
        sleepers: [MUM],
        bought: boughtPillows(input.lines, input.items),
        answers: [answer("1", 2, MUM.id)],
        links: [],
        fittings: [],
        fittingSleepers: new Map(),
        forOthers: new Set(["r-1"]),
      });
      expect(all.map(units)).toEqual([[], ["i-1#2"]]);
    }
  });
});

describe("answeredSleeperId", () => {
  it("is nobody (the buyer) for no answer and for me, in either view", () => {
    for (const audience of ["staff", "customer"] as const) {
      expect(answeredSleeperId(undefined, audience)).toBeNull();
      expect(answeredSleeperId(answer("1", 1, null), audience)).toBeNull();
      expect(answeredSleeperId(answer("1", 1, MUM.id), audience)).toBe(MUM.id);
    }
  });
});
