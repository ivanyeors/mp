import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({
  db: {} as FakeDb,
  staff: null as null | { userId: string; email: string; memberId: string },
  staffThrows: false,
  failInsert: false,
  failReads: false,
}));

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/auth/admin", () => ({
  getAdminContext: async () => {
    if (h.staffThrows) throw new Error("session store down");
    return h.staff;
  },
}));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return {
    supabaseAdmin: () => {
      const client = fakeSupabaseAdmin(h.db);
      return {
        from: (table: string) => {
          if (h.failReads && table === "mp_config_responses") throw new Error("down");
          const q = client.from(table);
          if (table !== "admin_audit_log" || !h.failInsert) return q;
          return { ...q, insert: () => Promise.resolve({ data: null, error: { message: "insert refused" } }) };
        },
      };
    },
  };
});

const {
  RESULT_WORK,
  RESULT_WORK_ENTITY,
  configuratorWork,
  currentStaff,
  kindOfWork,
  recordResultWork,
  resultIdsOfOrder,
} = await import("@/lib/results/staff-work-record");
const { CUSTOMER_LINK_ACTION, CUSTOMER_UNLINK_ACTION } = await import("@/lib/results/customer-link-rows");

const PROFILE = "11111111-1111-4111-8111-111111111111";
const R1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const R2 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const STAFF = { userId: "auth-solo", email: "solo@x.test", memberId: "m-solo" };

beforeEach(() => {
  h.staff = STAFF;
  h.staffThrows = false;
  h.failInsert = false;
  h.failReads = false;
  h.db = {
    mp_staff: [{ id: PROFILE, name: "Solo", admin_user_id: "m-solo", archived_at: null }],
    admin_audit_log: [],
    mp_config_responses: [
      { id: R1, order_id: "o1", status: "awaiting_payment" },
      { id: R2, order_id: "o1", status: "captured" },
      { id: "r3", order_id: "o2", status: "awaiting_payment" },
    ],
  };
});

describe("recordResultWork", () => {
  it("writes one Audit Log row per Result, keyed by the Result, naming the login and its profile", async () => {
    await recordResultWork({
      ctx: STAFF,
      resultIds: [R1, R2, R1, null, undefined, ""],
      action: "result.request_payment",
      before: { status: "held" },
      after: { status: "assigned" },
    });
    expect(h.db.admin_audit_log).toEqual([
      expect.objectContaining({
        entity_type: "mp_config_response",
        entity_id: R1,
        action: "result.request_payment",
        actor_id: "auth-solo",
        actor_email: "solo@x.test",
        actor_profile_id: PROFILE,
        before: { status: "held" },
        after: { status: "assigned" },
      }),
      expect.objectContaining({ entity_type: "mp_config_response", entity_id: R2, actor_profile_id: PROFILE }),
    ]);
    expect(RESULT_WORK_ENTITY).toBe("mp_config_response");
  });

  it("names the Paired build on each row of a paired Result, read from the Result or given by the caller", async () => {
    h.db.mp_config_responses!.push({ id: "anchor", paired_build_id: "anchor" }, { id: "companion", paired_build_id: "anchor" });
    await recordResultWork({ ctx: STAFF, resultIds: ["anchor", "companion", R1], action: "result.assign", after: { status: "held" } });
    expect(h.db.admin_audit_log!.map((r) => [r.entity_id, r.after])).toEqual([
      ["anchor", { status: "held", paired_build_id: "anchor" }],
      ["companion", { status: "held", paired_build_id: "anchor" }],
      [R1, { status: "held" }],
    ]);
    h.db.admin_audit_log = [];
    await recordResultWork({ ctx: STAFF, resultIds: ["companion"], action: "result.cancel", pairedBuildId: "deleted-anchor" });
    expect(h.db.admin_audit_log!.map((r) => [r.entity_id, r.after])).toEqual([["companion", { paired_build_id: "deleted-anchor" }]]);
  });

  it("still records the row, without the pair, when the pair can't be read", async () => {
    h.failReads = true;
    await recordResultWork({ ctx: STAFF, resultIds: [R1], action: "result.assign", after: { status: "held" } });
    expect(h.db.admin_audit_log).toEqual([expect.objectContaining({ entity_id: R1, action: "result.assign", after: { status: "held" } })]);
  });

  it("records nothing without a Staff session", async () => {
    await recordResultWork({ ctx: null, resultIds: [R1], action: "result.assign" });
    expect(h.db.admin_audit_log).toEqual([]);
  });

  it("never throws when the insert is refused", async () => {
    h.failInsert = true;
    await expect(recordResultWork({ ctx: STAFF, resultIds: [R1, R2], action: "result.assign" })).resolves.toBeUndefined();
    expect(h.db.admin_audit_log).toEqual([]);
  });

  it("currentStaff is null when the session cannot be read, never a throw", async () => {
    expect(await currentStaff()).toEqual(STAFF);
    h.staffThrows = true;
    expect(await currentStaff()).toBeNull();
  });
});

describe("resultIdsOfOrder", () => {
  it("lists an Order's Results, optionally by status, and is empty when it can't read", async () => {
    expect((await resultIdsOfOrder("o1")).sort()).toEqual([R1, R2].sort());
    expect(await resultIdsOfOrder("o1", "awaiting_payment")).toEqual([R1]);
    expect(await resultIdsOfOrder("o3")).toEqual([]);
    h.failReads = true;
    expect(await resultIdsOfOrder("o1")).toEqual([]);
  });
});

describe("Kind of work", () => {
  it("groups the vocabulary as the PRD's table does", () => {
    const byKind = (kind: string) =>
      Object.entries(RESULT_WORK)
        .filter(([, k]) => k === kind)
        .map(([a]) => a)
        .sort();
    expect(byKind("measured")).toEqual(["result.measured_by_change", "result.measured_by_set"]);
    expect(byKind("built")).toEqual(["result.assign", "result.filling_mix.save", "result.finish_for_customer", "result.reconfigure"]);
    expect(byKind("payment")).toEqual([
      "result.card_request",
      "result.marked_paid",
      "result.paid_in_store",
      "result.pay_in_store_made",
      "result.pay_link_made",
      "result.request_payment",
    ]);
    expect(byKind("other")).toEqual(
      [
        "result.archive",
        "result.cancel",
        "result.created_for_order",
        "result.customer_link",
        "result.customer_unlink",
        "result.delete",
        "result.dropped_by_order_cancel",
        "result.finish_order",
        "result.location_change",
        "result.measurements_edit",
        "result.order_link",
        "result.order_unlink",
        "result.send_to_build_team",
        "result.unarchive",
      ].sort(),
    );
    expect(kindOfWork("result.assign")).toBe("built");
    expect(kindOfWork("order.mark_paid")).toBeNull();
    expect(kindOfWork("toString")).toBeNull();
  });
});

function productFiles(dir: string): string[] {
  const full = join(process.cwd(), dir);
  if (!existsSync(full)) return [];
  return readdirSync(full).flatMap((name) => {
    if (name === "__tests__" || name === "node_modules" || name.startsWith(".")) return [];
    const child = join(dir, name);
    if (statSync(join(process.cwd(), child)).isDirectory()) return productFiles(child);
    return /\.tsx?$/.test(name) && !/\.(test|spec|check)\.tsx?$/.test(name) ? [child] : [];
  });
}

const CONSTANTS: Record<string, string> = { CUSTOMER_LINK_ACTION, CUSTOMER_UNLINK_ACTION };

function writtenResultActions(): Map<string, string[]> {
  const found = new Map<string, string[]>();
  const literals = (e: ts.Expression): string[] => {
    if (ts.isStringLiteralLike(e)) return [e.text];
    if (ts.isConditionalExpression(e)) return [...literals(e.whenTrue), ...literals(e.whenFalse)];
    if (ts.isParenthesizedExpression(e)) return literals(e.expression);
    if (ts.isIdentifier(e) && CONSTANTS[e.text]) return [CONSTANTS[e.text]!];
    return [];
  };
  for (const file of ["app", "lib"].flatMap(productFiles)) {
    const src = readFileSync(join(process.cwd(), file), "utf8");
    if (!src.includes("action")) continue;
    const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const visit = (n: ts.Node) => {
      if (ts.isPropertyAssignment(n) && ts.isIdentifier(n.name) && n.name.text === "action") {
        for (const a of literals(n.initializer).filter((x) => x.startsWith("result."))) found.set(a, [...(found.get(a) ?? []), file]);
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return found;
}

function directResultWrites(): Array<{ file: string; action: string; pairs: boolean }> {
  const writes: Array<{ file: string; action: string; pairs: boolean }> = [];
  const actionOf = (e: ts.Expression): string[] => {
    if (ts.isStringLiteralLike(e)) return [e.text];
    if (ts.isConditionalExpression(e)) return [...actionOf(e.whenTrue), ...actionOf(e.whenFalse)];
    if (ts.isIdentifier(e) && CONSTANTS[e.text]) return [CONSTANTS[e.text]!];
    return [];
  };
  for (const file of ["app", "lib"].flatMap(productFiles)) {
    const src = readFileSync(join(process.cwd(), file), "utf8");
    if (!/recordAdminAction|adminActionRecorded/.test(src)) continue;
    const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const visit = (n: ts.Node) => {
      const arg = ts.isCallExpression(n) && ts.isIdentifier(n.expression) && /^(recordAdminAction|adminActionRecorded)$/.test(n.expression.text) ? n.arguments[0] : undefined;
      if (arg && ts.isObjectLiteralExpression(arg)) {
        const prop = (name: string) =>
          arg.properties.find((p): p is ts.PropertyAssignment => ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === name);
        const after = prop("after")?.initializer;
        const pairs = Boolean(after && ts.isCallExpression(after) && ts.isIdentifier(after.expression) && after.expression.text === "withPairedBuild");
        for (const action of actionOf(prop("action")?.initializer ?? ts.factory.createNull()).filter((a) => a.startsWith("result."))) {
          writes.push({ file, action, pairs });
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return writes;
}

describe("a Paired build survives in the Audit Log", () => {
  it("every direct write of a result.* action names the Paired build of the Result it is on", () => {
    const writes = directResultWrites();
    expect(new Set(writes.map((w) => w.action))).toEqual(
      new Set([
        "result.delete",
        "result.cancel",
        "result.filling_mix.save",
        "result.finish_order",
        "result.archive",
        "result.unarchive",
        "result.customer_link",
        "result.customer_unlink",
      ]),
    );
    expect(writes.filter((w) => !w.pairs)).toEqual([]);
  });
});

describe("the action vocabulary is closed", () => {
  const written = writtenResultActions();

  it("every result.* action written anywhere is in the vocabulary", () => {
    expect([...written.keys()].filter((a) => !Object.hasOwn(RESULT_WORK, a))).toEqual([]);
  });

  it("every action in the vocabulary has a writer", () => {
    expect(Object.keys(RESULT_WORK).filter((a) => !written.has(a))).toEqual([]);
  });
});

describe("configuratorWork: what a configurator save records", () => {
  const draft = {
    status: null,
    is_final: false,
    measured_by_type: "by_user",
    measured_by_staff_id: null,
    location_id: null,
    data: { name: "Ada", shoulderLength: "40", notes: "" },
  };
  const live = { ...draft, status: "held", is_final: true, location_id: "loc-1" };
  const save = (o: Partial<Parameters<typeof configuratorWork>[0]>) =>
    configuratorWork({ autosave: false, existing: draft, saved: { data: draft.data }, sentKeys: [], finalized: false, ...o });

  it("a new Result stamped with a profile records Measured by set, even when the configurator autosaved it", () => {
    const stamped = { data: {}, measured_by_type: "staff", measured_by_staff_id: PROFILE };
    expect(save({ existing: null, saved: stamped, autosave: true })).toEqual([
      { action: "result.measured_by_set", after: { measured_by_type: "staff", measured_by_staff_id: PROFILE } },
    ]);
    expect(save({ existing: null, saved: { data: {} }, autosave: true })).toEqual([]);
    expect(save({ existing: null, saved: { data: {}, measured_by_type: "by_user", measured_by_staff_id: null } })).toEqual([]);
  });

  it("an autosave of an existing Draft records nothing, whatever it changed", () => {
    expect(
      save({
        autosave: true,
        saved: { data: { ...draft.data, shoulderLength: "42" }, measured_by_type: "staff", measured_by_staff_id: PROFILE },
        sentKeys: ["shoulderLength"],
      }),
    ).toEqual([]);
  });

  it("an autosave that finalizes the Draft records only Send to build team", () => {
    expect(
      save({
        autosave: true,
        saved: { data: { ...draft.data, shoulderLength: "42" }, measured_by_type: "staff", measured_by_staff_id: PROFILE, is_final: true, status: "held" },
        sentKeys: ["shoulderLength"],
        finalized: true,
      }),
    ).toEqual([{ action: "result.send_to_build_team", before: { status: null }, after: { is_final: true, status: "held" } }]);
  });

  it("changing Measured by records the before and after profile, on a Draft too", () => {
    expect(save({ saved: { data: draft.data, measured_by_type: "staff", measured_by_staff_id: PROFILE } })).toEqual([
      {
        action: "result.measured_by_change",
        before: { measured_by_type: "by_user", measured_by_staff_id: null },
        after: { measured_by_type: "staff", measured_by_staff_id: PROFILE },
      },
    ]);
    const measured = { ...live, measured_by_type: "staff", measured_by_staff_id: PROFILE };
    expect(save({ existing: measured, saved: { data: live.data, measured_by_type: "staff", measured_by_staff_id: PROFILE } })).toEqual([]);
    expect(save({ existing: measured, saved: { data: live.data, measured_by_type: "by_user", measured_by_staff_id: null } })).toEqual([
      expect.objectContaining({ action: "result.measured_by_change", after: { measured_by_type: "by_user", measured_by_staff_id: null } }),
    ]);
  });

  it("Send to Telegram or in-store finalize records Send to build team, once", () => {
    expect(save({ saved: { data: draft.data, is_final: true, status: "held" }, finalized: true })).toEqual([
      { action: "result.send_to_build_team", before: { status: null }, after: { is_final: true, status: "held" } },
    ]);
    expect(save({ saved: { data: draft.data, is_final: true }, finalized: false })).toEqual([]);
  });

  it("measurement and Location edits count only on a Result that is not a Draft, and only what changed", () => {
    const edit = { data: { ...live.data, shoulderLength: "42", notes: "" }, location_id: "loc-2" };
    expect(save({ existing: live, saved: edit, sentKeys: ["name", "shoulderLength", "notes"] })).toEqual([
      { action: "result.measurements_edit", after: { changed: ["shoulderLength"] } },
      { action: "result.location_change", before: { location_id: "loc-1" }, after: { location_id: "loc-2" } },
    ]);
    expect(save({ existing: draft, saved: edit, sentKeys: ["shoulderLength"] })).toEqual([]);
  });

  it("re-sending the same answers, blanks for missing ones, or the same Location records nothing", () => {
    const same = { data: { ...live.data, gender: "", sleepPainAreas: [] }, location_id: "loc-1" };
    expect(save({ existing: live, saved: same, sentKeys: ["name", "gender", "sleepPainAreas", "notes"] })).toEqual([]);
    expect(save({ existing: { ...live, data: null }, saved: { data: {} }, sentKeys: [] })).toEqual([]);
  });
});
