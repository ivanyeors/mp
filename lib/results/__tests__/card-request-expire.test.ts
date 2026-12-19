import { describe, expect, it } from "vitest";
import { expireCardRequests } from "@/lib/results/card-request-expire";

type Row = Record<string, unknown> & { id: string };

function fakeAdmin(rows: Map<string, Row>) {
  return {
    from: () => {
      const filters: Array<(r: Row) => boolean> = [];
      let patch: Record<string, unknown> | null = null;
      const b = {
        select: () => b,
        update: (p: Record<string, unknown>) => ((patch = p), b),
        eq: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), b),
        is: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), b),
        not: (c: string) => (filters.push((r) => (r[c] ?? null) !== null), b),
        lt: (c: string, v: string) => (filters.push((r) => String(r[c]) < v), b),
        in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), b),
        then: (resolve: (v: unknown) => unknown) => {
          const hit = [...rows.values()].filter((r) => filters.every((f) => f(r)));
          if (patch) for (const r of hit) rows.set(r.id, { ...r, ...patch });
          return Promise.resolve({ data: hit.map((r) => ({ ...r })), error: null }).then(resolve);
        },
      };
      return b;
    },
  };
}

const NOW = new Date("2026-12-14T00:00:00.000Z");
const OLD = "2026-12-06T00:00:00.000Z";
const FRESH = "2026-12-10T00:00:00.000Z";
const awaiting = (id: string, extra: Partial<Row> = {}): Row => ({
  id,
  status: "held",
  payment_intent_id: null,
  authorized_amount: 100,
  paired_build_id: null,
  updated_at: OLD,
  ...extra,
});

const run = async (list: Row[]) => {
  const rows = new Map(list.map((r) => [r.id, r]));
  const result = await expireCardRequests(fakeAdmin(rows) as never, NOW);
  return { result, status: (id: string) => rows.get(id)?.status };
};

describe("expireCardRequests", () => {
  it("closes a Result nobody authorised a card for in seven days", async () => {
    const { result, status } = await run([awaiting("a"), awaiting("fresh", { updated_at: FRESH })]);
    expect(result).toEqual({ ok: true, expired: 1 });
    expect(status("a")).toBe("expired");
    expect(status("fresh")).toBe("held");
  });

  it("never touches a Result with a card, or one sent with no card asked for", async () => {
    const { status } = await run([
      awaiting("paid", { payment_intent_id: "pi_1" }),
      awaiting("nocard", { authorized_amount: null }),
    ]);
    expect(status("paid")).toBe("held");
    expect(status("nocard")).toBe("held");
  });

  it("closes a pair together, on the Mpillow's clock", async () => {
    const { status } = await run([
      awaiting("p", { paired_build_id: "p" }),
      awaiting("b", { paired_build_id: "p", updated_at: FRESH }),
    ]);
    expect(status("p")).toBe("expired");
    expect(status("b")).toBe("expired");
  });

  it("keeps a pair whose Mpillow link is still live, however old the Mbolster row is", async () => {
    const { status } = await run([
      awaiting("p", { paired_build_id: "p", updated_at: FRESH }),
      awaiting("b", { paired_build_id: "p" }),
    ]);
    expect(status("p")).toBe("held");
    expect(status("b")).toBe("held");
  });

  it("keeps a Result whose build Staff saved, so Request payment can still send it", async () => {
    const { result, status } = await run([awaiting("saved", { final_amount: 337 }), awaiting("a")]);
    expect(result).toEqual({ ok: true, expired: 1 });
    expect(status("saved")).toBe("held");
    expect(status("a")).toBe("expired");
  });

  it("closes a pair whose only saved build was cancelled", async () => {
    const { status } = await run([
      awaiting("p", { paired_build_id: "p" }),
      awaiting("b", { paired_build_id: "p", final_amount: 163.5, status: "cancelled" }),
    ]);
    expect(status("p")).toBe("expired");
    expect(status("b")).toBe("cancelled");
  });

  it("keeps a pair once Staff saved either build", async () => {
    const { status } = await run([
      awaiting("p", { paired_build_id: "p" }),
      awaiting("b", { paired_build_id: "p", final_amount: 163.5 }),
    ]);
    expect(status("p")).toBe("held");
    expect(status("b")).toBe("held");
  });
});
