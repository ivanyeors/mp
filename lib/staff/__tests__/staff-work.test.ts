import { describe, expect, it } from "vitest";
import {
  STAFF_WORK_PAGE_SIZE,
  defaultStaffWorkRange,
  pageOfStaffWork,
  staffWorkRange,
  staffWorkRows,
  summariseStaffWork,
  type StaffWorkFacts,
  type StaffWorkSummary,
  type MeasuredByRow,
  type WorkAuditRow,
  type WorkResultDetail,
  type WorkResultRow,
} from "@/lib/staff/work";

const RANGE = { from: "2026-12-01", to: "2026-12-30" };
const sgt = (day: string, time = "10:00:00.000") => new Date(`${day}T${time}+08:00`).toISOString();

const LOGINS = [
  { id: "m-studio", email: "studio@example.com", auth_user_id: "auth-studio", is_active: true, role_id: "role-fulfil" },
  { id: "m-front", email: "front@example.com", auth_user_id: "auth-front", is_active: true, role_id: "role-fulfil" },
  { id: "m-priya", email: "priya@example.com", auth_user_id: "auth-priya", is_active: true, role_id: "role-manager" },
  { id: "m-leon", email: "leon@example.com", auth_user_id: "auth-leon", is_active: true, role_id: "role-marketing" },
  { id: "m-bare", email: "bare@example.com", auth_user_id: "auth-bare", is_active: true, role_id: "role-marketing" },
  { id: "m-gone", email: "gone@example.com", auth_user_id: "auth-gone", is_active: false, role_id: "role-fulfil" },
];

const PROFILES = [
  { id: "p-amy", name: "Amy", admin_user_id: "m-studio", created_at: "2026-01-01T00:00:00Z", archived_at: null },
  { id: "p-ben", name: "Ben", admin_user_id: "m-studio", created_at: "2026-01-01T00:00:00Z", archived_at: null },
  { id: "p-chloe", name: "Chloe", admin_user_id: "m-studio", created_at: "2026-01-01T00:00:00Z", archived_at: null },
  { id: "p-dana", name: "Dana", admin_user_id: "m-studio", created_at: "2026-01-01T00:00:00Z", archived_at: "2026-12-10T00:00:00Z" },
  { id: "p-old", name: "Olive", admin_user_id: "m-studio", created_at: "2026-01-01T00:00:00Z", archived_at: "2026-11-01T00:00:00Z" },
  { id: "p-eve", name: "Eve", admin_user_id: "m-front", created_at: "2026-01-01T00:00:00Z", archived_at: null },
  { id: "p-finn", name: "Finn", admin_user_id: "m-front", created_at: "2026-01-01T00:00:00Z", archived_at: null },
  { id: "p-priya", name: "Priya", admin_user_id: "m-priya", created_at: "2026-01-01T00:00:00Z", archived_at: null },
  { id: "p-leon", name: "Leon", admin_user_id: "m-leon", created_at: "2026-01-01T00:00:00Z", archived_at: null },
  { id: "p-gus", name: "Gus", admin_user_id: "m-gone", created_at: "2026-01-01T00:00:00Z", archived_at: null },
];

const ROLES = [
  { id: "role-fulfil", name: "Fulfilment" },
  { id: "role-manager", name: "Manager" },
  { id: "role-marketing", name: "Marketing" },
];

const LOGIN_OF: Record<string, string> = Object.fromEntries(PROFILES.map((p) => [p.id, p.admin_user_id]));
const AUTH_OF: Record<string, string> = Object.fromEntries(LOGINS.map((l) => [l.id, l.auth_user_id]));

function by(profileId: string): Pick<WorkAuditRow, "actor_id" | "actor_email" | "actor_profile_id"> {
  const login = LOGINS.find((l) => l.id === LOGIN_OF[profileId])!;
  return { actor_id: login.auth_user_id, actor_email: login.email, actor_profile_id: profileId };
}

function unpicked(memberId: string): Pick<WorkAuditRow, "actor_id" | "actor_email" | "actor_profile_id"> {
  const login = LOGINS.find((l) => l.id === memberId)!;
  return { actor_id: AUTH_OF[memberId]!, actor_email: login.email, actor_profile_id: null };
}

const row = (
  who: Pick<WorkAuditRow, "actor_id" | "actor_email" | "actor_profile_id">,
  action: string,
  resultId: string,
  createdAt: string,
): WorkAuditRow => ({ ...who, action, entity_id: resultId, created_at: createdAt });

const result = (id: string, over: Partial<WorkResultRow> = {}): WorkResultRow => ({
  id,
  created_at: "2026-11-01T02:00:00Z",
  status: "held",
  paired_build_id: null,
  reordered_from: null,
  measured_by_staff_id: null,
  assisted_by_admin_id: null,
  ...over,
});

const facts = (over: Partial<StaffWorkFacts> = {}): StaffWorkFacts => ({
  range: RANGE,
  recordedSince: "2026-11-20T00:00:00Z",
  audit: [],
  results: [],
  measuredByHistory: [],
  logins: LOGINS,
  roles: ROLES,
  profiles: PROFILES,
  ...over,
});

type SummaryProfile = StaffWorkSummary["logins"][number]["profiles"][number];

function seat(summary: StaffWorkSummary, email: string, name: string): SummaryProfile | undefined {
  return summary.logins.find((l) => l.email === email)?.profiles.find((p) => p.name === name);
}

const zero = { measured: 0, built: 0, payment: 0, other: 0 };

function detail(id: string, over: Partial<WorkResultDetail> = {}): WorkResultDetail {
  return {
    id,
    created_at: "2026-12-05T02:00:00Z",
    status: "held",
    source: "online_purchase",
    payment_intent_id: "pi_1",
    order_id: null,
    topup_paid_at: null,
    authorized_amount: 120,
    assigned_at: null,
    archived_at: null,
    paired_build_id: null,
    reordered_from: null,
    customer_email: `${id}@example.com`,
    customer_name: `Customer ${id}`,
    order: null,
    ...over,
  };
}

function page(f: StaffWorkFacts, who: { memberId: string; profileId: string | null }, details: WorkResultDetail[] = [], kind: "all" | "measured" | "built" | "payment" | "other" = "all", cursor: string | null = null) {
  const { items, ...head } = pageOfStaffWork(f, { who, kind, cursor });
  return { ...head, rows: staffWorkRows(items, details, new Date("2026-12-31T00:00:00Z")) };
}

describe("summariseStaffWork", () => {
  it("counts Results by Kind of work for the profile that did them", () => {
    const s = summariseStaffWork(
      facts({
        audit: [
          row(by("p-amy"), "result.measured_by_set", "r1", sgt("2026-12-02")),
          row(by("p-amy"), "result.assign", "r2", sgt("2026-12-03")),
          row(by("p-amy"), "result.filling_mix.save", "r3", sgt("2026-12-03", "11:00:00.000")),
          row(by("p-amy"), "result.request_payment", "r4", sgt("2026-12-04")),
          row(by("p-amy"), "result.send_to_build_team", "r5", sgt("2026-12-05")),
          row(by("p-ben"), "result.marked_paid", "r6", sgt("2026-12-06")),
        ],
      }),
      "all",
    );
    expect(seat(s, "studio@example.com", "Amy")).toMatchObject({
      profileId: "p-amy",
      results: 5,
      counts: { measured: 1, built: 2, payment: 1, other: 1 },
      latestAt: sgt("2026-12-05"),
    });
    expect(seat(s, "studio@example.com", "Ben")).toMatchObject({ results: 1, counts: { ...zero, payment: 1 } });
    expect(s.totals).toMatchObject({ results: 6, profilesActive: 2, measuredByStaff: 1, built: 2, nobodyChosen: 0 });
  });

  it("counts a Result with several actions once in Results and once per Kind", () => {
    const f = facts({
      audit: [
        row(by("p-amy"), "result.measured_by_set", "r1", sgt("2026-12-02", "09:00:00.000")),
        row(by("p-amy"), "result.send_to_build_team", "r1", sgt("2026-12-02", "09:30:00.000")),
        row(by("p-amy"), "result.assign", "r1", sgt("2026-12-03", "09:00:00.000")),
        row(by("p-amy"), "result.assign", "r1", sgt("2026-12-03", "15:00:00.000")),
        row(by("p-amy"), "result.request_payment", "r1", sgt("2026-12-04")),
      ],
    });
    const s = summariseStaffWork(f, "all");
    expect(seat(s, "studio@example.com", "Amy")).toMatchObject({
      results: 1,
      counts: { measured: 1, built: 1, payment: 1, other: 1 },
    });
    expect(s.totals).toMatchObject({ results: 1, measuredByStaff: 1, built: 1 });
    const p = page(f, { memberId: "m-studio", profileId: "p-amy" }, [detail("r1")]);
    expect(p.counts).toEqual({ all: 1, measured: 1, built: 1, payment: 1, other: 1 });
    expect(p.rows).toHaveLength(1);
    expect(p.rows[0]!.kinds).toEqual(["measured", "built", "payment", "other"]);
    expect(p.rows[0]!.actions.map((a) => a.label)).toEqual([
      "Requested payment",
      "Saved the build",
      "Saved the build",
      "Sent to the build team",
      "Measured",
    ]);
  });

  it("counts a Result once when one action wrote two rows for it", () => {
    const f = facts({
      audit: [
        row(by("p-amy"), "result.measured_by_set", "r1", sgt("2026-12-02", "09:00:00.120")),
        row(by("p-amy"), "result.measured_by_set", "r1", sgt("2026-12-02", "09:00:00.160")),
      ],
    });
    const s = summariseStaffWork(f, "all");
    expect(seat(s, "studio@example.com", "Amy")).toMatchObject({ results: 1, counts: { ...zero, measured: 1 } });
    expect(s.totals.measuredByStaff).toBe(1);
    const p = page(f, { memberId: "m-studio", profileId: "p-amy" }, [detail("r1")]);
    expect(p.rows[0]!.actions).toEqual([{ label: "Measured", at: sgt("2026-12-02", "09:00:00.120") }]);
  });

  it("puts a shared login's unpicked work under that login's own Nobody chosen, after its profiles", () => {
    const s = summariseStaffWork(
      facts({
        audit: [
          row(by("p-amy"), "result.assign", "r1", sgt("2026-12-02")),
          row(unpicked("m-studio"), "result.request_payment", "r2", sgt("2026-12-03")),
          row(unpicked("m-studio"), "result.measured_by_change", "r3", sgt("2026-12-04")),
          row(unpicked("m-front"), "result.card_request", "r4", sgt("2026-12-05")),
          row(unpicked("m-bare"), "result.archive", "r5", sgt("2026-12-06")),
        ],
      }),
      "all",
    );
    const studio = s.logins.find((l) => l.email === "studio@example.com")!;
    expect(studio.shared).toBe(true);
    expect(studio.profiles.at(-1)).toMatchObject({
      profileId: null,
      name: "Nobody chosen",
      results: 2,
      counts: { ...zero, measured: 1, payment: 1 },
    });
    expect(seat(s, "front@example.com", "Nobody chosen")).toMatchObject({ profileId: null, results: 1, counts: { ...zero, payment: 1 } });
    expect(seat(s, "bare@example.com", "No Staff profile")).toMatchObject({ profileId: null, results: 1 });
    expect(s.totals.nobodyChosen).toBe(4);
  });

  it("lands a personal login's rows on its one profile, with or without a profile on the row", () => {
    const s = summariseStaffWork(
      facts({
        audit: [
          row(unpicked("m-priya"), "result.cancel", "r1", sgt("2026-12-02")),
          row(by("p-priya"), "result.assign", "r2", sgt("2026-12-03")),
          row({ actor_id: null, actor_email: "PRIYA@example.com", actor_profile_id: null }, "result.archive", "r3", sgt("2026-12-04")),
        ],
      }),
      "all",
    );
    const priya = s.logins.find((l) => l.email === "priya@example.com")!;
    expect(priya.shared).toBe(false);
    expect(priya.profiles).toEqual([
      { profileId: "p-priya", name: "Priya", archived: false, results: 3, counts: { ...zero, built: 1, other: 2 }, latestAt: sgt("2026-12-04") },
    ]);
    expect(s.totals.nobodyChosen).toBe(0);
  });

  it("still lists profiles with no work in the dates, with zero counts", () => {
    const s = summariseStaffWork(facts({ audit: [row(by("p-amy"), "result.assign", "r1", sgt("2026-12-02"))] }), "all");
    expect(seat(s, "leon@example.com", "Leon")).toEqual({
      profileId: "p-leon",
      name: "Leon",
      archived: false,
      results: 0,
      counts: zero,
      latestAt: null,
    });
    expect(seat(s, "studio@example.com", "Chloe")).toMatchObject({ results: 0, latestAt: null });
    expect(s.logins.find((l) => l.email === "bare@example.com")!.profiles).toEqual([]);
    expect(s.logins.map((l) => l.email)[0]).toBe("studio@example.com");
  });

  it("keeps an archived profile's name when it has work, and leaves out archived profiles without work", () => {
    const f = facts({ audit: [row(by("p-dana"), "result.reconfigure", "r1", sgt("2026-12-02"))] });
    const s = summariseStaffWork(f, "all");
    expect(seat(s, "studio@example.com", "Dana")).toMatchObject({ profileId: "p-dana", archived: true, results: 1 });
    expect(seat(s, "studio@example.com", "Olive")).toBeUndefined();
    expect(page(f, { memberId: "m-studio", profileId: "p-dana" }, [detail("r1")]).who).toEqual({
      memberId: "m-studio",
      profileId: "p-dana",
      name: "Dana",
      email: "studio@example.com",
      roleName: "Fulfilment",
      shared: true,
      archived: true,
    });
  });

  it("shows a deactivated login only when it has work", () => {
    const idle = summariseStaffWork(facts(), "all");
    expect(idle.logins.find((l) => l.email === "gone@example.com")).toBeUndefined();
    const busy = summariseStaffWork(facts({ audit: [row(by("p-gus"), "result.assign", "r1", sgt("2026-12-02"))] }), "all");
    expect(busy.logins.find((l) => l.email === "gone@example.com")).toMatchObject({ deactivated: true });
  });

  it("counts a Paired build as one Result, once, although both of its Results have rows", () => {
    const f = facts({
      audit: [
        row(by("p-amy"), "result.assign", "anchor", sgt("2026-12-02", "09:00:00.000")),
        row(by("p-amy"), "result.assign", "companion", sgt("2026-12-02", "09:10:00.000")),
        row(by("p-amy"), "result.request_payment", "anchor", sgt("2026-12-03", "09:00:00.010")),
        row(by("p-amy"), "result.request_payment", "companion", sgt("2026-12-03", "09:00:00.090")),
      ],
      results: [result("anchor", { paired_build_id: "anchor" }), result("companion", { paired_build_id: "anchor" })],
    });
    const s = summariseStaffWork(f, "all");
    expect(seat(s, "studio@example.com", "Amy")).toMatchObject({ results: 1, counts: { ...zero, built: 1, payment: 1 } });
    expect(s.totals).toMatchObject({ results: 1, built: 1 });
    const p = page(f, { memberId: "m-studio", profileId: "p-amy" }, [
      detail("anchor", { paired_build_id: "anchor" }),
      detail("companion", { paired_build_id: "anchor", customer_name: null }),
    ]);
    expect(p.total).toBe(1);
    expect(p.rows).toHaveLength(1);
    expect(p.rows[0]).toMatchObject({ resultId: "anchor", paired: true, exists: true, customerName: "Customer anchor" });
    expect(p.rows[0]!.actions.map((a) => a.label)).toEqual(["Requested payment", "Saved the build", "Saved the build"]);
  });

  it("counts a Draft that was never submitted as Measured and says Draft", () => {
    const f = facts({
      audit: [row(by("p-amy"), "result.measured_by_set", "draft", sgt("2026-12-02"))],
      results: [result("draft", { status: null, created_at: sgt("2026-12-02", "09:59:59.000"), measured_by_staff_id: "p-amy" })],
    });
    const s = summariseStaffWork(f, "all");
    expect(seat(s, "studio@example.com", "Amy")).toMatchObject({ results: 1, counts: { ...zero, measured: 1 } });
    const p = page(f, { memberId: "m-studio", profileId: "p-amy" }, [detail("draft", { status: null, payment_intent_id: null })]);
    expect(p.rows[0]).toMatchObject({ status: "Draft", kinds: ["measured"] });
  });

  it("counts a Result measured before the release from Measured by, once, and never on top of a Measured by row", () => {
    const recordedSince = sgt("2026-12-20", "12:00:00.000");
    const f = facts({
      recordedSince,
      audit: [
        row(by("p-amy"), "result.measured_by_set", "both", recordedSince),
        row(by("p-amy"), "result.measured_by_set", "same", sgt("2026-12-20", "12:30:00.000")),
      ],
      results: [
        result("old", { created_at: sgt("2026-12-05"), measured_by_staff_id: "p-ben" }),
        result("old-draft", { created_at: sgt("2026-12-06"), status: null, measured_by_staff_id: "p-ben" }),
        result("both", { created_at: sgt("2026-12-20", "11:59:59.900"), measured_by_staff_id: "p-ben" }),
        result("same", { created_at: sgt("2026-12-20", "11:59:59.950"), measured_by_staff_id: "p-amy" }),
        result("reorder", { created_at: sgt("2026-12-07"), measured_by_staff_id: "p-chloe", reordered_from: "old" }),
      ],
    });
    const s = summariseStaffWork(f, "all");
    expect(seat(s, "studio@example.com", "Ben")).toMatchObject({ results: 2, counts: { ...zero, measured: 2 } });
    expect(seat(s, "studio@example.com", "Amy")).toMatchObject({ results: 2, counts: { ...zero, measured: 2 } });
    expect(seat(s, "studio@example.com", "Chloe")).toMatchObject({ results: 0 });
    expect(s.totals.measuredByStaff).toBe(4);
    expect(s.recordedSince).toBe("2026-12-20");

    const ben = page(f, { memberId: "m-studio", profileId: "p-ben" }, [detail("old"), detail("old-draft", { status: null })]);
    expect(ben.rows.map((r) => [r.resultId, r.actions])).toEqual([
      ["old-draft", [{ label: "Measured", at: sgt("2026-12-06"), fromMeasuredBy: true }]],
      ["old", [{ label: "Measured", at: sgt("2026-12-05"), fromMeasuredBy: true }]],
    ]);
    const amy = page(f, { memberId: "m-studio", profileId: "p-amy" }, [detail("both"), detail("same")]);
    expect(amy.rows.find((r) => r.resultId === "same")!.actions).toEqual([{ label: "Measured", at: sgt("2026-12-20", "12:30:00.000") }]);
  });

  it("counts every Measured by as pre-release when nothing has been recorded yet", () => {
    const s = summariseStaffWork(
      facts({ recordedSince: null, results: [result("r1", { created_at: sgt("2026-12-28"), measured_by_staff_id: "p-chloe" })] }),
      "all",
    );
    expect(s.recordedSince).toBeNull();
    expect(seat(s, "studio@example.com", "Chloe")).toMatchObject({ results: 1, counts: { ...zero, measured: 1 } });
  });

  it("counts the Assist link as Other under Nobody chosen on a shared login, and on the one profile of a personal login", () => {
    const f = facts({
      results: [
        result("a1", { created_at: sgt("2026-12-03"), assisted_by_admin_id: "m-studio", status: null }),
        result("a2", { created_at: sgt("2026-12-04"), assisted_by_admin_id: "m-priya" }),
        result("a3", { created_at: sgt("2026-12-05"), assisted_by_admin_id: "m-priya", reordered_from: "a2" }),
        result("a4", { created_at: sgt("2026-11-05"), assisted_by_admin_id: "m-priya" }),
      ],
    });
    const s = summariseStaffWork(f, "all");
    expect(seat(s, "studio@example.com", "Nobody chosen")).toMatchObject({ results: 1, counts: { ...zero, other: 1 } });
    expect(seat(s, "priya@example.com", "Priya")).toMatchObject({ results: 1, counts: { ...zero, other: 1 } });
    const p = page(f, { memberId: "m-studio", profileId: null }, [detail("a1", { status: null })]);
    expect(p.who).toMatchObject({ name: "Nobody chosen", profileId: null, shared: true });
    expect(p.rows[0]!.actions).toEqual([{ label: "Sent the Assist link", at: sgt("2026-12-03") }]);
  });

  it("counts customer-measured Results that were submitted, a pair once and never a Reorder", () => {
    const s = summariseStaffWork(
      facts({
        results: [
          result("c1", { created_at: sgt("2026-12-02") }),
          result("c2", { created_at: sgt("2026-12-02"), paired_build_id: "c2" }),
          result("c3", { created_at: sgt("2026-12-02"), paired_build_id: "c2" }),
          result("c4", { created_at: sgt("2026-12-02"), status: null }),
          result("c5", { created_at: sgt("2026-12-02"), reordered_from: "c1" }),
        ],
      }),
      "all",
    );
    expect(s.totals.measuredByCustomer).toBe(2);
  });

  it("reads Asia/Singapore calendar days", () => {
    const s = summariseStaffWork(
      facts({
        range: { from: "2026-12-01", to: "2026-12-01" },
        audit: [
          row(by("p-amy"), "result.assign", "in-early", "2026-11-30T16:00:00.000Z"),
          row(by("p-amy"), "result.assign", "in-late", "2026-12-01T15:59:59.999Z"),
          row(by("p-amy"), "result.assign", "out-before", "2026-11-30T15:59:59.999Z"),
          row(by("p-amy"), "result.assign", "out-after", "2026-12-01T16:00:00.000Z"),
        ],
      }),
      "all",
    );
    expect(seat(s, "studio@example.com", "Amy")!.results).toBe(2);
  });

  it("keeps a role's logins only when scoped to that role", () => {
    const s = summariseStaffWork(
      facts({
        audit: [row(by("p-amy"), "result.assign", "r1", sgt("2026-12-02")), row(by("p-priya"), "result.assign", "r2", sgt("2026-12-02"))],
      }),
      "role-manager",
    );
    expect(s.logins.map((l) => l.email)).toEqual(["priya@example.com"]);
    expect(s.totals).toMatchObject({ results: 1, profilesActive: 1, built: 1 });
  });

  it("returns no audit snapshot", () => {
    const f = facts({
      audit: [{ ...row(by("p-amy"), "result.measurements_edit", "r1", sgt("2026-12-02")), before: { neck: 41 }, after: { changed: ["neck"] } } as WorkAuditRow],
    });
    const out = JSON.stringify([summariseStaffWork(f, "all"), page(f, { memberId: "m-studio", profileId: "p-amy" }, [detail("r1")])]);
    expect(out).not.toMatch(/before|after|changed|neck/);
  });
});

describe("a Paired build after one of its Results is deleted", () => {
  const onPair = (r: WorkAuditRow, anchor = "anchor"): WorkAuditRow => ({ ...r, paired_build_id: anchor });
  const amy = { memberId: "m-studio", profileId: "p-amy" };

  it("deleting the unpaid Mbolster leaves one Result, built once, on one paired drill row for the anchor", () => {
    const f = facts({
      audit: [
        onPair(row(by("p-amy"), "result.assign", "anchor", sgt("2026-12-02", "09:00:00.000"))),
        onPair(row(by("p-amy"), "result.assign", "companion", sgt("2026-12-02", "09:10:00.000"))),
        onPair(row(by("p-amy"), "result.delete", "companion", sgt("2026-12-03"))),
      ],
      results: [result("anchor", { paired_build_id: "anchor" })],
    });
    const s = summariseStaffWork(f, "all");
    expect(seat(s, "studio@example.com", "Amy")).toMatchObject({ results: 1, counts: { ...zero, built: 1, other: 1 } });
    expect(s.totals).toMatchObject({ results: 1, built: 1 });
    const p = page(f, amy, [detail("anchor", { paired_build_id: "anchor" })]);
    expect(p.total).toBe(1);
    expect(p.rows).toHaveLength(1);
    expect(p.rows[0]).toMatchObject({ resultId: "anchor", exists: true, paired: true, customerName: "Customer anchor" });
    expect(p.rows[0]!.actions.map((a) => a.label)).toEqual(["Deleted", "Saved the build", "Saved the build"]);
  });

  it("deleting the anchor, which cancels the Mbolster and clears its link, still leaves one Result", () => {
    const f = facts({
      audit: [
        onPair(row(by("p-amy"), "result.assign", "anchor", sgt("2026-12-02", "09:00:00.000"))),
        onPair(row(by("p-amy"), "result.assign", "companion", sgt("2026-12-02", "09:10:00.000"))),
        onPair(row(by("p-amy"), "result.delete", "anchor", sgt("2026-12-03", "09:00:00.000"))),
        { ...onPair(row(by("p-amy"), "result.cancel", "companion", sgt("2026-12-03", "09:00:00.300"))), paired_with: "anchor" },
      ],
      results: [result("companion", { status: "cancelled", paired_build_id: null })],
    });
    const s = summariseStaffWork(f, "all");
    expect(seat(s, "studio@example.com", "Amy")).toMatchObject({ results: 1, counts: { ...zero, built: 1, other: 1 } });
    expect(s.totals).toMatchObject({ results: 1, built: 1 });
    const p = page(f, amy, [detail("companion", { status: "cancelled", paired_build_id: null, customer_name: "Grace Tan" })]);
    expect(p.rows).toHaveLength(1);
    expect(p.rows[0]).toMatchObject({ resultId: "anchor", exists: false, status: "Deleted", paired: true, customerName: "Grace Tan" });
  });

  it("shows a paired row from the surviving Mbolster when only the Mbolster was worked on and the anchor is gone", () => {
    const f = facts({
      audit: [
        onPair(row(by("p-ben"), "result.assign", "companion", sgt("2026-12-02", "09:10:00.000"))),
        onPair(row(by("p-amy"), "result.delete", "anchor", sgt("2026-12-03", "09:00:00.000"))),
        { ...onPair(row(by("p-amy"), "result.cancel", "companion", sgt("2026-12-03", "09:00:00.300"))), paired_with: "anchor" },
      ],
      results: [result("companion", { status: "cancelled", paired_build_id: null })],
    });
    const p = page(f, { memberId: "m-studio", profileId: "p-ben" }, [
      detail("companion", { status: "cancelled", paired_build_id: null, customer_name: "Grace Tan", customer_email: "grace@example.com" }),
    ]);
    expect(p.rows).toEqual([
      expect.objectContaining({
        resultId: "anchor",
        exists: false,
        status: "Deleted",
        paired: true,
        customerName: "Grace Tan",
        customerEmail: "grace@example.com",
      }),
    ]);
  });

  it("folds a cascaded cancel that names only the anchor it was cancelled with", () => {
    const f = facts({
      audit: [
        row(by("p-amy"), "result.cancel", "anchor", sgt("2026-12-03", "09:00:00.000")),
        { ...row(by("p-amy"), "result.cancel", "companion", sgt("2026-12-03", "09:00:00.300")), paired_with: "anchor" },
      ],
    });
    const s = summariseStaffWork(f, "all");
    expect(seat(s, "studio@example.com", "Amy")).toMatchObject({ results: 1, counts: { ...zero, other: 1 } });
    expect(page(f, amy).rows.map((r) => r.resultId)).toEqual(["anchor"]);
  });
});

describe("work on a row that names no Staff profile", () => {
  const DECEMBER = { from: "2026-12-01", to: "2026-12-31" };
  const studio = (benArchivedAt: string | null, amyArchivedAt: string | null = null) => [
    { id: "p-amy", name: "Amy", admin_user_id: "m-studio", created_at: "2026-01-01T00:00:00Z", archived_at: amyArchivedAt },
    { id: "p-ben", name: "Ben", admin_user_id: "m-studio", created_at: "2026-01-01T00:00:00Z", archived_at: benArchivedAt },
    ...PROFILES.filter((p) => p.admin_user_id !== "m-studio"),
  ];
  const asked = [row(unpicked("m-studio"), "result.request_payment", "r1", sgt("2026-12-03"))];

  it("stays under the shared login's Nobody chosen after one of its two profiles is archived", () => {
    const before = summariseStaffWork(facts({ range: DECEMBER, audit: asked, profiles: studio(null) }), "all");
    const archived = facts({ range: DECEMBER, audit: asked, profiles: studio(sgt("2026-12-10")) });
    const after = summariseStaffWork(archived, "all");
    for (const s of [before, after]) {
      expect(seat(s, "studio@example.com", "Nobody chosen")).toMatchObject({ profileId: null, results: 1, counts: { ...zero, payment: 1 } });
      expect(seat(s, "studio@example.com", "Amy")).toMatchObject({ results: 0, counts: zero });
    }
    expect(after.totals.nobodyChosen).toBe(1);
    expect(after.totals.nobodyChosen).toBe(before.totals.nobodyChosen);
    const p = page(archived, { memberId: "m-studio", profileId: null }, [detail("r1")]);
    expect(p.who).toMatchObject({ name: "Nobody chosen", profileId: null, shared: false });
    expect(p.rows.map((r) => r.resultId)).toEqual(["r1"]);
  });

  it("names the entry No Staff profile once the login has no live profile, and still counts it", () => {
    const s = summariseStaffWork(facts({ range: DECEMBER, audit: asked, profiles: studio(sgt("2026-12-10"), sgt("2026-12-11")) }), "all");
    expect(seat(s, "studio@example.com", "No Staff profile")).toMatchObject({ profileId: null, results: 1 });
    expect(s.totals.nobodyChosen).toBe(1);
  });

  it("after the release, goes to the one profile a login had then, and to Nobody chosen when it had two", () => {
    const s = summariseStaffWork(
      facts({
        recordedSince: sgt("2026-12-10"),
        audit: [
          row(unpicked("m-leon"), "result.archive", "r1", sgt("2026-12-10")),
          row(unpicked("m-front"), "result.archive", "r2", sgt("2026-12-11")),
        ],
      }),
      "all",
    );
    expect(seat(s, "leon@example.com", "Leon")).toMatchObject({ profileId: "p-leon", results: 1, counts: { ...zero, other: 1 } });
    expect(seat(s, "leon@example.com", "Nobody chosen")).toBeUndefined();
    expect(seat(s, "front@example.com", "Nobody chosen")).toMatchObject({ profileId: null, results: 1, counts: { ...zero, other: 1 } });
    expect(seat(s, "front@example.com", "Eve")).toMatchObject({ results: 0 });
    expect(s.totals.nobodyChosen).toBe(1);
  });

  it("keeps a personal login's earlier work on its first profile after the login gains a second one", () => {
    const quinn = { id: "p-quinn", name: "Quinn", admin_user_id: "m-priya", created_at: sgt("2026-12-15"), archived_at: null };
    const f = facts({
      recordedSince: sgt("2026-12-10"),
      profiles: [...PROFILES, quinn],
      audit: [
        row(unpicked("m-priya"), "result.cancel", "r1", sgt("2026-12-02")),
        row(by("p-priya"), "result.assign", "r2", sgt("2026-12-12")),
        row(unpicked("m-priya"), "result.archive", "r3", sgt("2026-12-20")),
      ],
      results: [result("r4", { created_at: sgt("2026-12-05"), assisted_by_admin_id: "m-priya" })],
    });
    const s = summariseStaffWork(f, "all");
    const priya = s.logins.find((l) => l.email === "priya@example.com")!;
    expect(priya.shared).toBe(true);
    expect(seat(s, "priya@example.com", "Priya")).toMatchObject({ results: 3, counts: { ...zero, built: 1, other: 2 } });
    expect(seat(s, "priya@example.com", "Quinn")).toMatchObject({ results: 0 });
    expect(seat(s, "priya@example.com", "Nobody chosen")).toMatchObject({ results: 1, counts: { ...zero, other: 1 } });
    expect(page(f, { memberId: "m-priya", profileId: "p-priya" }).rows.map((r) => r.resultId)).toEqual(["r2", "r4", "r1"]);
  });

  it("reads a row from before the login's first profile existed as that profile's", () => {
    const late = PROFILES.map((p) => (p.id === "p-leon" ? { ...p, created_at: sgt("2026-12-05") } : p));
    const s = summariseStaffWork(
      facts({ recordedSince: sgt("2026-12-10"), profiles: late, audit: [row(unpicked("m-leon"), "result.cancel", "r1", sgt("2026-12-02"))] }),
      "all",
    );
    expect(seat(s, "leon@example.com", "Leon")).toMatchObject({ results: 1 });
    expect(s.totals.nobodyChosen).toBe(0);
  });
});

describe("Measured by on a Result with no Measured by row", () => {
  it("counts a Result the old build made after the cut-over, once, for the column's profile, and never on top of a row", () => {
    const f = facts({
      recordedSince: sgt("2026-12-05"),
      audit: [row(by("p-amy"), "result.measured_by_set", "with-row", sgt("2026-12-08", "10:00:01.000"))],
      results: [
        result("old-build", { created_at: sgt("2026-12-07"), measured_by_staff_id: "p-chloe" }),
        result("with-row", { created_at: sgt("2026-12-08"), measured_by_staff_id: "p-ben" }),
        result("row-outside", { created_at: sgt("2026-12-09"), measured_by_staff_id: "p-ben" }),
      ],
      measuredByHistory: [{ entity_id: "row-outside", action: "result.measured_by_set", created_at: sgt("2027-01-02"), before: null }],
    });
    const s = summariseStaffWork(f, "all");
    expect(seat(s, "studio@example.com", "Chloe")).toMatchObject({ results: 1, counts: { ...zero, measured: 1 } });
    expect(seat(s, "studio@example.com", "Amy")).toMatchObject({ results: 1, counts: { ...zero, measured: 1 } });
    expect(seat(s, "studio@example.com", "Ben")).toMatchObject({ results: 0 });
    expect(s.totals.measuredByStaff).toBe(2);
    expect(s.recordedSince).toBe("2026-12-05");
    const chloe = page(f, { memberId: "m-studio", profileId: "p-chloe" }, [detail("old-build")]);
    expect(chloe.rows.map((r) => [r.resultId, r.actions])).toEqual([
      ["old-build", [{ label: "Measured", at: sgt("2026-12-07"), fromMeasuredBy: true }]],
    ]);
  });

  const change = (resultId: string, at: string, before: unknown, after: unknown, who = by("p-amy")) => ({
    audit: row(who, "result.measured_by_change", resultId, at),
    history: { entity_id: resultId, action: "result.measured_by_change", created_at: at, before } satisfies MeasuredByRow,
    after,
  });
  const staff = (id: string) => ({ measured_by_type: "staff", measured_by_staff_id: id });

  it("credits the original Measured by in the Result's own dates when it was changed later, and only the change in the change's dates", () => {
    const later = change("r1", sgt("2026-12-20"), staff("p-ben"), staff("p-chloe"));
    const r1 = result("r1", { created_at: sgt("2026-12-10"), measured_by_staff_id: "p-chloe" });
    const early = facts({ range: { from: "2026-12-01", to: "2026-12-15" }, results: [r1], measuredByHistory: [later.history] });
    const s = summariseStaffWork(early, "all");
    expect(seat(s, "studio@example.com", "Ben")).toMatchObject({ results: 1, counts: { ...zero, measured: 1 } });
    expect(seat(s, "studio@example.com", "Chloe")).toMatchObject({ results: 0 });
    expect(seat(s, "studio@example.com", "Amy")).toMatchObject({ results: 0 });
    expect(s.totals).toMatchObject({ results: 1, measuredByStaff: 1, measuredByCustomer: 0 });
    expect(page(early, { memberId: "m-studio", profileId: "p-ben" }).rows[0]!.actions).toEqual([
      { label: "Measured", at: sgt("2026-12-10"), fromMeasuredBy: true },
    ]);

    const t = summariseStaffWork(facts({ range: { from: "2026-12-16", to: "2026-12-31" }, audit: [later.audit], results: [r1] }), "all");
    expect(seat(t, "studio@example.com", "Amy")).toMatchObject({ results: 1, counts: { ...zero, measured: 1 } });
    expect(seat(t, "studio@example.com", "Ben")).toMatchObject({ results: 0 });
    expect(seat(t, "studio@example.com", "Chloe")).toMatchObject({ results: 0 });
    expect(t.totals).toMatchObject({ results: 1, measuredByStaff: 1 });
  });

  it("credits both the original Measured by and the change when both fall in the dates, counting the Result once", () => {
    const changed = change("r1", sgt("2026-12-05"), staff("p-ben"), staff("p-chloe"));
    const f = facts({
      audit: [changed.audit],
      results: [result("r1", { created_at: sgt("2026-12-03"), measured_by_staff_id: "p-chloe" })],
      measuredByHistory: [changed.history],
    });
    const s = summariseStaffWork(f, "all");
    expect(seat(s, "studio@example.com", "Ben")).toMatchObject({ results: 1, counts: { ...zero, measured: 1 } });
    expect(seat(s, "studio@example.com", "Amy")).toMatchObject({ results: 1, counts: { ...zero, measured: 1 } });
    expect(seat(s, "studio@example.com", "Chloe")).toMatchObject({ results: 0 });
    expect(s.totals).toMatchObject({ results: 1, measuredByStaff: 1, measuredByCustomer: 0 });
  });

  it("counts an original Measured by of the customer as measured by the customer, not Staff", () => {
    const changed = change("r1", sgt("2026-12-05"), { measured_by_type: "by_user", measured_by_staff_id: null }, staff("p-ben"));
    const s = summariseStaffWork(
      facts({
        audit: [changed.audit],
        results: [result("r1", { created_at: sgt("2026-12-03"), measured_by_staff_id: "p-ben" })],
        measuredByHistory: [changed.history],
      }),
      "all",
    );
    expect(seat(s, "studio@example.com", "Ben")).toMatchObject({ results: 0 });
    expect(seat(s, "studio@example.com", "Amy")).toMatchObject({ results: 1, counts: { ...zero, measured: 1 } });
    expect(s.totals).toMatchObject({ measuredByCustomer: 1, measuredByStaff: 1 });
  });

  it("never adds the stand-in when a real Measured by set row exists, at any time", () => {
    const changed = change("r1", sgt("2027-01-04"), staff("p-ben"), staff("p-chloe"));
    const s = summariseStaffWork(
      facts({
        results: [result("r1", { created_at: sgt("2026-12-30", "23:59:59.000"), measured_by_staff_id: "p-chloe" })],
        measuredByHistory: [
          { entity_id: "r1", action: "result.measured_by_set", created_at: sgt("2026-12-31", "00:00:00.200"), before: null },
          changed.history,
        ],
      }),
      "all",
    );
    expect(s.totals).toMatchObject({ results: 0, measuredByStaff: 0, measuredByCustomer: 0 });
    for (const name of ["Ben", "Chloe", "Amy"]) expect(seat(s, "studio@example.com", name)).toMatchObject({ results: 0 });
  });
});

describe("pageOfStaffWork and staffWorkRows", () => {
  it("pages 25 at a time, newest first, stable across equal timestamps", () => {
    const same = sgt("2026-12-10");
    const ids = Array.from({ length: 30 }, (_, i) => `r${String(i).padStart(2, "0")}`);
    const f = facts({ audit: ids.map((id) => row(by("p-amy"), "result.assign", id, same)) });
    const who = { memberId: "m-studio", profileId: "p-amy" };
    const first = page(f, who);
    expect(first.rows).toHaveLength(STAFF_WORK_PAGE_SIZE);
    expect(first.total).toBe(30);
    expect(first.nextCursor).not.toBeNull();
    const second = page(f, who, [], "all", first.nextCursor);
    const again = page(f, who, [], "all", first.nextCursor);
    expect(second.rows.map((r) => r.resultId)).toEqual(again.rows.map((r) => r.resultId));
    expect(second.nextCursor).toBeNull();
    const seen = [...first.rows, ...second.rows].map((r) => r.resultId);
    expect(seen).toEqual([...ids].reverse());
  });

  it("filters by Kind and reports every Kind's count", () => {
    const f = facts({
      audit: [
        row(by("p-amy"), "result.assign", "r1", sgt("2026-12-02")),
        row(by("p-amy"), "result.request_payment", "r2", sgt("2026-12-03")),
        row(by("p-amy"), "result.assign", "r3", sgt("2026-12-04")),
      ],
    });
    const built = page(f, { memberId: "m-studio", profileId: "p-amy" }, [], "built");
    expect(built.rows.map((r) => r.resultId)).toEqual(["r3", "r1"]);
    expect(built.total).toBe(2);
    expect(built.counts).toEqual({ all: 3, measured: 0, built: 2, payment: 1, other: 0 });
  });

  it("shows a deleted Result without a link", () => {
    const f = facts({ audit: [row(by("p-amy"), "result.delete", "gone", sgt("2026-12-02"))] });
    const p = page(f, { memberId: "m-studio", profileId: "p-amy" }, []);
    expect(p.rows[0]).toMatchObject({ resultId: "gone", exists: false, status: "Deleted", customerName: null, customerEmail: null });
  });

  it("gives each Result its Results bucket, or Archived", () => {
    const f = facts({
      audit: [
        row(by("p-amy"), "result.assign", "waiting", sgt("2026-12-02")),
        row(by("p-amy"), "result.archive", "filed", sgt("2026-12-03")),
        row(by("p-amy"), "result.reconfigure", "todo", sgt("2026-12-04")),
      ],
    });
    const p = page(f, { memberId: "m-studio", profileId: "p-amy" }, [
      detail("waiting", { status: "assigned", assigned_at: "2026-12-02T02:00:00Z", created_at: "2026-12-29T00:00:00Z" }),
      detail("filed", { status: null, payment_intent_id: null, archived_at: "2026-12-03T02:00:00Z" }),
      detail("todo", { status: "held" }),
    ]);
    expect(Object.fromEntries(p.rows.map((r) => [r.resultId, r.status]))).toEqual({
      waiting: "Waiting on customer",
      filed: "Archived",
      todo: "To do",
    });
  });

  it("refuses a profile that is not on that login, and a bad cursor", () => {
    expect(() => page(facts(), { memberId: "m-front", profileId: "p-amy" })).toThrow("Unknown Staff profile");
    expect(() => page(facts(), { memberId: "m-nobody", profileId: null })).toThrow("Unknown login");
    expect(() => page(facts(), { memberId: "m-studio", profileId: "p-amy" }, [], "all", "yesterday")).toThrow("Invalid cursor");
  });
});

describe("staffWorkRange", () => {
  it("takes real calendar days, from before to, at most 366 days", () => {
    expect(staffWorkRange("2026-01-01", "2026-12-31")).toEqual({ from: "2026-01-01", to: "2026-12-31" });
    expect(staffWorkRange("2028-01-01", "2028-12-31")).toEqual({ from: "2028-01-01", to: "2028-12-31" });
    expect(staffWorkRange("2026-01-01", "2027-01-01")).toEqual({ from: "2026-01-01", to: "2027-01-01" });
    expect(staffWorkRange("2026-01-01", "2027-01-02")).toBeNull();
    expect(staffWorkRange("2026-12-02", "2026-12-01")).toBeNull();
    expect(staffWorkRange("2026-02-30", "2026-03-01")).toBeNull();
    expect(staffWorkRange("2026-12-1", "2026-12-02")).toBeNull();
    expect(staffWorkRange(undefined, "2026-12-02")).toBeNull();
  });

  it("defaults to the last 30 Singapore days, today included", () => {
    expect(defaultStaffWorkRange(new Date("2026-12-21T17:00:00Z"))).toEqual({ from: "2026-11-23", to: "2026-12-22" });
  });
});
