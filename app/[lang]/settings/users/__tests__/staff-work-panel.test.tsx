// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { settle } from "@/components/block-editor/__tests__/dom";
import type { MemberRow, RoleRow } from "@/lib/auth/members";
import { ADMIN_PERMISSIONS } from "@/lib/auth/permissions";
import type { PolicyActor } from "@/lib/auth/role-policy";
import type { StaffWorkResultsPage, StaffWorkSummary } from "@/lib/staff/work";
import type { RolesLens, RolesView } from "../tabs";

const h = vi.hoisted(() => ({
  loadStaffWorkSummary: vi.fn(),
  loadStaffWorkResults: vi.fn(),
  onShowMembers: vi.fn(),
  onShowProfiles: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("../staff-work-actions", () => ({
  loadStaffWorkSummary: h.loadStaffWorkSummary,
  loadStaffWorkResults: h.loadStaffWorkResults,
}));

const { RolesTab } = await import("../roles-tab");

const NOW = new Date("2026-12-21T04:00:00.000Z");
const hoursAgo = (n: number) => new Date(NOW.getTime() - n * 3_600_000).toISOString();

const STUDIO = "20000000-0000-4000-8000-000000000001";
const PRIYA_LOGIN = "20000000-0000-4000-8000-000000000002";
const EMPTY_LOGIN = "20000000-0000-4000-8000-000000000003";
const AMY = "30000000-0000-4000-8000-000000000001";
const BEN = "30000000-0000-4000-8000-000000000002";
const CHLOE = "30000000-0000-4000-8000-000000000003";
const PRIYA = "30000000-0000-4000-8000-000000000004";
const GRACE = "40000000-0000-4000-8000-000000000001";
const GONE = "40000000-0000-4000-8000-000000000002";
const PAIR = "40000000-0000-4000-8000-000000000003";

const role = (id: string, name: string, system = false): RoleRow => ({
  id,
  key: id,
  name,
  description: null,
  is_system: system,
  grants_all: system,
  permissions: [],
  memberCount: 0,
});
const ROLES = [role("r-owner", "Owner", true), role("r-desk", "Desk"), role("r-lead", "Lead")];
const MEMBERS: MemberRow[] = [];
const OWNER: PolicyActor = { memberId: "m1", isOwner: true, grantsAll: true, permissions: new Set(ADMIN_PERMISSIONS) };

const counts = (measured: number, built: number, payment: number, other: number) => ({ measured, built, payment, other });

const SUMMARY: StaffWorkSummary = {
  range: { from: "2026-11-22", to: "2026-12-21" },
  recordedSince: "2026-12-09",
  totals: { results: 9, profilesActive: 3, measuredByStaff: 4, measuredByCustomer: 6, built: 5, nobodyChosen: 2 },
  logins: [
    {
      memberId: STUDIO,
      email: "studio@example.com",
      roleId: "r-desk",
      roleName: "Desk",
      shared: true,
      deactivated: false,
      profiles: [
        { profileId: AMY, name: "Amy", archived: false, results: 5, counts: counts(3, 3, 2, 1), latestAt: hoursAgo(2) },
        { profileId: BEN, name: "Ben", archived: false, results: 2, counts: counts(0, 2, 0, 0), latestAt: hoursAgo(26) },
        { profileId: CHLOE, name: "Chloe", archived: false, results: 0, counts: counts(0, 0, 0, 0), latestAt: null },
        { profileId: null, name: "Nobody chosen", archived: false, results: 2, counts: counts(0, 0, 1, 1), latestAt: hoursAgo(24 * 9) },
      ],
    },
    {
      memberId: PRIYA_LOGIN,
      email: "priya@example.com",
      roleId: "r-lead",
      roleName: "Lead",
      shared: false,
      deactivated: false,
      profiles: [{ profileId: PRIYA, name: "Priya", archived: false, results: 3, counts: counts(1, 0, 2, 0), latestAt: hoursAgo(0.5) }],
    },
    { memberId: EMPTY_LOGIN, email: "nobody-works-here@example.com", roleId: "r-lead", roleName: "Lead", shared: false, deactivated: false, profiles: [] },
  ],
};

const AMY_WHO = { memberId: STUDIO, profileId: AMY, name: "Amy", email: "studio@example.com", roleName: "Desk", shared: true, archived: false };

const row = (over: Partial<StaffWorkResultsPage["rows"][number]>): StaffWorkResultsPage["rows"][number] => ({
  resultId: GRACE,
  exists: true,
  customerName: "Grace Tan",
  customerEmail: "grace.tan@example.com",
  paired: false,
  reorder: false,
  status: "Waiting on customer",
  kinds: ["measured", "payment", "other"],
  actions: [
    { label: "Requested payment", at: "2026-12-21T02:02:00.000Z" },
    { label: "Sent to the build team", at: "2026-12-20T08:40:00.000Z" },
    { label: "Measured", at: "2026-12-20T08:31:00.000Z" },
  ],
  latestAt: "2026-12-21T02:02:00.000Z",
  ...over,
});

const PAGE_1: StaffWorkResultsPage = {
  who: AMY_WHO,
  range: SUMMARY.range,
  counts: { all: 3, measured: 3, built: 3, payment: 2, other: 1 },
  rows: [
    row({}),
    row({
      resultId: PAIR,
      exists: false,
      customerName: "Marcus Lim",
      customerEmail: "marcus.lim@example.com",
      paired: true,
      status: "Deleted",
      kinds: ["built"],
      actions: [
        { label: "Saved the fillings", at: "2026-12-19T03:00:00.000Z" },
        { label: "Saved the build", at: "2026-12-19T02:00:00.000Z" },
        { label: "Saved the build", at: "2026-12-18T02:00:00.000Z" },
      ],
      latestAt: "2026-12-19T03:00:00.000Z",
    }),
  ],
  total: 3,
  nextCursor: "2026-12-19T03:00:00.000Z|40000000-0000-4000-8000-000000000003",
};

const PAGE_2: StaffWorkResultsPage = {
  ...PAGE_1,
  rows: [
    row({
      resultId: GONE,
      exists: false,
      customerName: null,
      customerEmail: null,
      status: "Deleted",
      kinds: ["other"],
      actions: [{ label: "Sent to the build team", at: "2026-12-10T02:00:00.000Z" }],
      latestAt: "2026-12-10T02:00:00.000Z",
    }),
  ],
  nextCursor: null,
};

let root: Root | null = null;

function mount({
  canSeeStaffWork = true,
  lens = "work",
  scope = "all",
  initial = SUMMARY,
}: { canSeeStaffWork?: boolean; lens?: RolesLens; scope?: string; initial?: StaffWorkSummary | null } = {}) {
  const view: RolesView = { scope, lens, profile: null };
  function Harness() {
    const [roles, setRoles] = useState(ROLES);
    return (
      <RolesTab
        actor={OWNER}
        roles={roles}
        members={MEMBERS}
        profiles={[]}
        canEditRoles
        canSeeStaffWork={canSeeStaffWork}
        initialView={view}
        initialStaffWork={initial}
        setRoles={setRoles}
        onShowMembers={h.onShowMembers}
        onShowProfiles={h.onShowProfiles}
      />
    );
  }
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<Harness />));
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const text = () => document.body.textContent ?? "";
const buttons = () => [...document.querySelectorAll<HTMLButtonElement>("button")];
const button = (name: string | RegExp) =>
  buttons().find((b) => (typeof name === "string" ? b.textContent?.trim() === name || b.getAttribute("aria-label") === name : name.test(b.textContent ?? ""))) ?? null;
const press = async (el: Element | null) => {
  expect(el).not.toBeNull();
  await act(async () => (el as HTMLElement).click());
  await settle();
};
const focused = (find: () => Element | null) => vi.waitFor(() => expect(document.activeElement).toBe(find()));
const openLens = async (name: string) => {
  const tab = [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.textContent === name)!;
  await act(async () => {
    tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
  });
  await settle();
};
const railButton = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('nav[aria-label="Roles"] button')].find((b) => b.textContent?.startsWith(name)) ?? null;
const tableRow = (name: string) =>
  [...document.querySelectorAll<HTMLTableRowElement>("table tr")].find((tr) => tr.querySelector("th")?.textContent?.startsWith(name)) ?? null;
const cells = (tr: HTMLTableRowElement) => [...tr.querySelectorAll("td")].map((td) => td.textContent);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  h.loadStaffWorkSummary.mockReset().mockResolvedValue(SUMMARY);
  h.loadStaffWorkResults.mockReset().mockResolvedValue(PAGE_1);
  h.onShowMembers.mockReset();
  h.onShowProfiles.mockReset();
  window.history.replaceState(null, "", "/en-sg/settings/users?tab=roles");
});

afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  await settle();
  document.body.innerHTML = "";
  vi.useRealTimers();
});

describe("who sees Staff work", () => {
  it("without users-staff-work there is no lens strip, no panel and no load, even when the URL asked for it", async () => {
    mount({ canSeeStaffWork: false, lens: "work", initial: null });
    expect(document.querySelector('[role="tablist"]')).toBeNull();
    expect(document.querySelector('section[aria-label="Staff work"]')).toBeNull();
    expect(text()).not.toContain("Which Staff profiles worked on which Results");
    expect(text()).toContain("Compare what each role can open and change.");
    await press(railButton("Desk"));
    expect(h.loadStaffWorkSummary).not.toHaveBeenCalled();
    expect(h.loadStaffWorkResults).not.toHaveBeenCalled();
  });

  it("with it, the lens strip is Access and Staff work, and Staff work renders the summary's profiles and counts", () => {
    mount();
    expect([...document.querySelectorAll('[role="tab"]')].map((t) => t.textContent)).toEqual(["Access", "Staff work"]);
    expect(document.querySelector('[role="tab"][aria-selected="true"]')!.textContent).toBe("Staff work");
    expect(h.loadStaffWorkSummary).not.toHaveBeenCalled();

    const tiles = text();
    expect(tiles).toContain("Results worked on9by 3 Staff profiles");
    expect(tiles).toContain("Measured by Staff46 measured by the customer");
    expect(tiles).toContain("Built5build or fillings saved");
    expect(tiles).toContain("Nobody chosen2not credited to a Staff profile");

    expect(document.querySelector("caption")!.textContent).toBe("Staff work from 22 Nov 2026 to 21 Dec 2026");
    const heads = [...document.querySelectorAll("thead th")].map((th) => th.textContent);
    expect(heads).toEqual(["Staff profile", "Results", "Measured", "Built", "Payment", "Other", "Latest", "Open"]);

    const groups = [...document.querySelectorAll('th[scope="rowgroup"]')].map((th) => th.textContent);
    expect(groups).toEqual(["studio@example.comDeskShared login · 3 profiles", "priya@example.comLeadPersonal login"]);

    expect(cells(tableRow("Amy")!)).toEqual(["5", "3", "3", "2", "1", "2h ago", ""]);
    expect(cells(tableRow("Ben")!)).toEqual(["2", "—none", "2", "—none", "—none", "Yesterday", ""]);
    expect(cells(tableRow("Priya")!)).toEqual(["3", "1", "—none", "2", "—none", "30m ago", ""]);
    expect(cells(tableRow("Nobody chosen")!).slice(0, 1).concat(cells(tableRow("Nobody chosen")!).slice(5, 6))).toEqual(["2", "12 Dec"]);

    expect(button("Open Amy's Results")).not.toBeNull();
    expect(button("Open Nobody chosen on studio@example.com")).not.toBeNull();
    expect(tableRow("Chloe")!.querySelector("button")).toBeNull();
    expect(cells(tableRow("Chloe")!)).toEqual(["—none", "—none", "—none", "—none", "—none", "—", ""]);
    expect(tableRow("Nobody chosen")!.className).toContain("italic");
    expect(button("About Nobody chosen")).not.toBeNull();
    expect(text()).not.toContain("nobody-works-here@example.com");
  });

  it("says that before the first recorded day only who did the customisation is known, and not when there is no such day", () => {
    mount();
    expect(text()).toContain("Before 9 Dec 2026, only who did the customisation is known.");
    act(() => root?.unmount());
    document.body.innerHTML = "";
    mount({ initial: { ...SUMMARY, recordedSince: null } });
    expect(text()).not.toContain("only who did the customisation is known");
    act(() => root?.unmount());
    document.body.innerHTML = "";
    mount({ initial: { ...SUMMARY, recordedSince: "2026-11-22" } });
    expect(text()).not.toContain("only who did the customisation is known");
  });

  it("phones get one list row per profile, grouped under its login", () => {
    mount();
    const phone = [...document.querySelectorAll<HTMLElement>("section[aria-label]")].find((s) => s.getAttribute("aria-label") === "studio@example.com")!;
    expect(phone.textContent).toContain("Shared login · 3 profiles");
    const rows = [...phone.querySelectorAll("li")].map((li) => li.textContent);
    expect(rows[0]).toBe("Amy5 Results · 2h agoMeasured 3 · Built 3 · Payment 2 · Other 1");
    expect(rows[2]).toBe("ChloeNo Results in these dates");
    expect(phone.querySelectorAll("li")[2]!.querySelector("button")).toBeNull();
  });
});

describe("loading Staff work from the handlers", () => {
  it("opening the lens loads the last 30 days for the scope; presets and the rail reload; reopening the same scope does not", async () => {
    mount({ lens: "access", initial: null });
    expect(h.loadStaffWorkSummary).not.toHaveBeenCalled();

    await openLens("Staff work");
    expect(h.loadStaffWorkSummary).toHaveBeenCalledTimes(1);
    expect(h.loadStaffWorkSummary).toHaveBeenLastCalledWith({ from: "2026-11-22", to: "2026-12-21", scope: "all" });
    expect(text()).toContain("Results worked on9");

    await press(button("Last 7 days"));
    expect(h.loadStaffWorkSummary).toHaveBeenLastCalledWith({ from: "2026-12-15", to: "2026-12-21", scope: "all" });
    expect(button("Last 7 days")!.getAttribute("aria-pressed")).toBe("true");

    await press(railButton("Desk"));
    expect(h.loadStaffWorkSummary).toHaveBeenLastCalledWith({ from: "2026-12-15", to: "2026-12-21", scope: "r-desk" });
    expect(h.loadStaffWorkSummary).toHaveBeenCalledTimes(3);

    await openLens("Access");
    await openLens("Staff work");
    expect(h.loadStaffWorkSummary).toHaveBeenCalledTimes(3);

    await openLens("Access");
    await press(railButton("Lead"));
    expect(h.loadStaffWorkSummary).toHaveBeenCalledTimes(3);
    await openLens("Staff work");
    expect(h.loadStaffWorkSummary).toHaveBeenLastCalledWith({ from: "2026-12-15", to: "2026-12-21", scope: "r-lead" });
  });

  it("an answer for an older range is dropped when a newer one was asked for", async () => {
    const slow = deferred<StaffWorkSummary>();
    const newer = { ...SUMMARY, totals: { ...SUMMARY.totals, results: 4 } };
    mount();
    h.loadStaffWorkSummary.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(newer);
    await press(button("Last 90 days"));
    expect(document.querySelector('section[aria-label="Staff work"]')!.getAttribute("aria-busy")).toBe("true");
    await press(button("Last 7 days"));
    expect(text()).toContain("Results worked on4");
    await act(async () => slow.resolve({ ...SUMMARY, totals: { ...SUMMARY.totals, results: 77 } }));
    await settle();
    expect(text()).toContain("Results worked on4");
    expect(text()).not.toContain("Results worked on77");
  });

  it("a failed load says so and tries again", async () => {
    mount({ lens: "access", initial: null });
    h.loadStaffWorkSummary.mockRejectedValueOnce(new Error("boom"));
    await openLens("Staff work");
    expect(text()).toContain("Couldn't load Staff work.");
    await press(button("Try again"));
    expect(h.loadStaffWorkSummary).toHaveBeenCalledTimes(2);
    expect(text()).toContain("Results worked on9");
  });

  it("a page that opened on Staff work with nothing loaded shows the error, not an empty panel", () => {
    mount({ initial: null });
    expect(text()).toContain("Couldn't load Staff work.");
  });
});

describe("a profile's Results", () => {
  it("opening a profile loads its first page, chips reload by kind, Load more appends, and back returns focus", async () => {
    mount();
    h.loadStaffWorkResults.mockResolvedValueOnce(PAGE_1).mockResolvedValueOnce(PAGE_2);
    await press(button("Open Amy's Results"));
    expect(h.loadStaffWorkResults).toHaveBeenLastCalledWith({
      from: "2026-11-22",
      to: "2026-12-21",
      who: { memberId: STUDIO, profileId: AMY },
      kind: "all",
      cursor: null,
    });
    const heading = document.querySelector("h3")!;
    expect(heading.textContent).toBe("Amy");
    await focused(() => heading);
    expect(text()).toContain("studio@example.com · Desk · Shared login");
    expect([...document.querySelectorAll('[aria-label="Kind of work"] button')].map((b) => b.textContent)).toEqual([
      "All work 3",
      "Measured 3",
      "Built 3",
      "Payment 2",
      "Other 1",
    ]);
    expect(text()).toContain("Showing 2 of 3");

    await press(button("Load more"));
    expect(h.loadStaffWorkResults).toHaveBeenLastCalledWith({
      from: "2026-11-22",
      to: "2026-12-21",
      who: { memberId: STUDIO, profileId: AMY },
      kind: "all",
      cursor: PAGE_1.nextCursor,
    });
    expect([...document.querySelectorAll("tbody tr[data-result]")].map((tr) => tr.getAttribute("data-result"))).toEqual([GRACE, PAIR, GONE]);
    expect(text()).toContain("Showing 3 of 3");
    expect(button("Load more")).toBeNull();

    h.loadStaffWorkResults.mockResolvedValueOnce({ ...PAGE_1, rows: [PAGE_1.rows[1]!], total: 1, nextCursor: null });
    await press(button("Built 3"));
    expect(h.loadStaffWorkResults).toHaveBeenLastCalledWith({
      from: "2026-11-22",
      to: "2026-12-21",
      who: { memberId: STUDIO, profileId: AMY },
      kind: "built",
      cursor: null,
    });
    expect(button("Built 3")!.getAttribute("aria-pressed")).toBe("true");
    expect([...document.querySelectorAll("tbody tr[data-result]")].map((tr) => tr.getAttribute("data-result"))).toEqual([PAIR]);

    const back = document.querySelector('section[aria-labelledby="staff-work-drill-heading"] > button');
    expect(back!.textContent).toBe(" Staff work");
    await press(back);
    expect(document.querySelector("h3")).toBeNull();
    await focused(() => button("Open Amy's Results"));
  });

  it("changing the dates in a profile reloads both its page and the summary", async () => {
    mount();
    await press(button("Open Amy's Results"));
    await focused(() => document.querySelector("h3"));
    h.loadStaffWorkResults.mockClear();
    h.loadStaffWorkSummary.mockClear();
    await press(document.querySelector('[role="group"][aria-label="Staff work dates"] button'));
    const day = await vi.waitFor(() => {
      const found = [...document.querySelectorAll<HTMLButtonElement>('[role="gridcell"] button, button[name="day"]')].find((b) =>
        /^1$/.test(b.textContent?.trim() ?? ""),
      );
      if (!found) throw new Error("no day yet");
      return found;
    });
    await press(day);
    expect(h.loadStaffWorkResults).not.toHaveBeenCalled();
    await press(document.querySelector('td[data-day="2026-12-21"] button'));
    expect(h.loadStaffWorkResults).toHaveBeenCalledTimes(1);
    const asked = h.loadStaffWorkResults.mock.calls[0]![0] as { from: string; to: string; cursor: string | null; kind: string };
    expect(asked.from).toMatch(/-01$/);
    expect(asked.to).toBe("2026-12-21");
    expect(asked).toMatchObject({ kind: "all", cursor: null });
    expect(h.loadStaffWorkSummary).toHaveBeenLastCalledWith({ from: asked.from, to: "2026-12-21", scope: "all" });
  });

  it("Load more waits while another kind is loading, so the list is that kind's first page and nothing else", async () => {
    mount();
    await press(button("Open Amy's Results"));
    const built = deferred<StaffWorkResultsPage>();
    h.loadStaffWorkResults.mockClear().mockReturnValueOnce(built.promise);
    await press(button("Built 3"));
    await press(button("Load more"));
    expect(h.loadStaffWorkResults).toHaveBeenCalledTimes(1);
    expect(button("Load more")!.disabled).toBe(true);
    expect(h.loadStaffWorkResults).toHaveBeenLastCalledWith(expect.objectContaining({ kind: "built", cursor: null }));

    await act(async () => built.resolve({ ...PAGE_1, rows: [PAGE_1.rows[1]!], total: 2, nextCursor: "2026-12-19T03:00:00.000Z|" + PAIR }));
    await settle();
    expect([...document.querySelectorAll("tbody tr[data-result]")].map((tr) => tr.getAttribute("data-result"))).toEqual([PAIR]);
    expect(text()).toContain("Showing 1 of 2");
    expect(button("Load more")!.disabled).toBe(false);
  });

  it("a Load more answer that arrives after the kind changed is not added to the new list", async () => {
    mount();
    await press(button("Open Amy's Results"));
    const more = deferred<StaffWorkResultsPage>();
    const built = deferred<StaffWorkResultsPage>();
    h.loadStaffWorkResults.mockClear().mockReturnValueOnce(more.promise).mockReturnValueOnce(built.promise);
    await press(button("Load more"));
    await press(button("Built 3"));
    expect(h.loadStaffWorkResults.mock.calls.map((c) => (c[0] as { kind: string; cursor: string | null }).cursor)).toEqual([
      PAGE_1.nextCursor,
      null,
    ]);
    await act(async () => built.resolve({ ...PAGE_1, rows: [PAGE_1.rows[1]!], total: 1, nextCursor: null }));
    await act(async () => more.resolve(PAGE_2));
    await settle();
    expect([...document.querySelectorAll("tbody tr[data-result]")].map((tr) => tr.getAttribute("data-result"))).toEqual([PAIR]);
    expect(text()).toContain("Showing 1 of 1");
  });

  it("shows each Result's customer, chips, what was done and its times; a deleted Result has no link", async () => {
    mount();
    h.loadStaffWorkResults.mockResolvedValueOnce({ ...PAGE_1, rows: [...PAGE_1.rows, ...PAGE_2.rows], nextCursor: null });
    await press(button("Open Amy's Results"));
    const heads = [...document.querySelectorAll("thead th")].map((th) => th.textContent);
    expect(heads).toEqual(["Customer", "What Amy did", "Status", "Latest", "Times and link"]);

    const grace = document.querySelector<HTMLTableRowElement>(`tr[data-result="${GRACE}"]`)!;
    expect(cells(grace).slice(0, 4)).toEqual([
      "Grace Tangrace.tan@example.com",
      "Measured · Sent to the build team · Requested payment",
      "Waiting on customer",
      "1h ago",
    ]);
    expect([...grace.querySelectorAll("a")].map((a) => [a.getAttribute("href"), a.getAttribute("aria-label")])).toEqual([
      [`/en-sg/settings/results/${GRACE}`, null],
      [`/en-sg/settings/results/${GRACE}`, "Open Grace Tan's Result"],
    ]);

    const pair = document.querySelector<HTMLTableRowElement>(`tr[data-result="${PAIR}"]`)!;
    expect(cells(pair).slice(0, 3)).toEqual(["Marcus LimPaired buildmarcus.lim@example.com", "Saved the build ×2 · Saved the fillings", "Deleted"]);
    expect(pair.querySelector("a")).toBeNull();

    const gone = document.querySelector<HTMLTableRowElement>(`tr[data-result="${GONE}"]`)!;
    expect(cells(gone).slice(0, 3)).toEqual(["Result deleted", "Sent to the build team", "Deleted"]);
    expect(gone.querySelector("a")).toBeNull();
    expect(gone.className).toContain("text-muted-foreground");

    await press(button("Show times for Grace Tan"));
    expect(button("Show times for Grace Tan")!.getAttribute("aria-expanded")).toBe("true");
    const times = grace.nextElementSibling!.querySelectorAll("li");
    expect([...times].map((li) => li.textContent)).toEqual([
      "21 Dec, 10:02Requested payment",
      "20 Dec, 16:40Sent to the build team",
      "20 Dec, 16:31Measured",
    ]);

    const phoneRows = [...document.querySelectorAll("details")];
    expect(phoneRows).toHaveLength(3);
    expect(phoneRows[0]!.querySelector("a")!.textContent).toBe("Open Result");
    expect(phoneRows[1]!.querySelector("a")).toBeNull();
  });

  it("Nobody chosen opens with its login in the heading and the reason underneath", async () => {
    mount();
    const nobody = { ...AMY_WHO, profileId: null, name: "Nobody chosen" };
    h.loadStaffWorkResults.mockResolvedValueOnce({ ...PAGE_1, who: nobody });
    await press(button("Open Nobody chosen on studio@example.com"));
    expect(h.loadStaffWorkResults).toHaveBeenLastCalledWith(expect.objectContaining({ who: { memberId: STUDIO, profileId: null } }));
    expect(document.querySelector("h3")!.textContent).toBe("Nobody chosen on studio@example.com");
    expect(text()).toContain(
      "Work done while nobody had picked who they were. Ask the team to pick their name under Working as when they start.",
    );
    expect([...document.querySelectorAll("thead th")].map((th) => th.textContent)[1]).toBe("What was done");
  });

  it("an empty kind offers all work again, and an empty profile says so", async () => {
    mount();
    h.loadStaffWorkResults.mockResolvedValueOnce(PAGE_1);
    await press(button("Open Amy's Results"));
    h.loadStaffWorkResults.mockResolvedValueOnce({ ...PAGE_1, rows: [], total: 0, nextCursor: null });
    await press(button("Payment 2"));
    expect(text()).toContain("Amy didn't take payment for any Results in these dates.");
    h.loadStaffWorkResults.mockResolvedValueOnce({ ...PAGE_1, rows: [], total: 0, nextCursor: null });
    await press(button("Show all work"));
    expect(h.loadStaffWorkResults).toHaveBeenLastCalledWith(expect.objectContaining({ kind: "all", cursor: null }));
    expect(text()).toContain("Amy didn't work on any Results in these dates.");
    expect(button("Show all work")).toBeNull();
  });

  it("changing the role closes the profile", async () => {
    mount();
    await press(button("Open Amy's Results"));
    expect(document.querySelector("h3")).not.toBeNull();
    await press(railButton("Desk"));
    expect(document.querySelector("h3")).toBeNull();
    expect(h.loadStaffWorkSummary).toHaveBeenLastCalledWith({ from: "2026-11-22", to: "2026-12-21", scope: "r-desk" });
  });
});

describe("empty Staff work", () => {
  it("no work in the dates offers the last 90 days", async () => {
    const empty = {
      ...SUMMARY,
      totals: { results: 0, profilesActive: 0, measuredByStaff: 0, measuredByCustomer: 0, built: 0, nobodyChosen: 0 },
      logins: [{ ...SUMMARY.logins[0]!, profiles: SUMMARY.logins[0]!.profiles.filter((p) => p.profileId).map((p) => ({ ...p, results: 0 })) }],
    };
    mount({ initial: empty });
    expect(text()).toContain("No Staff worked on Results between 22 Nov and 21 Dec 2026.");
    await press(button("Show the last 90 days"));
    expect(h.loadStaffWorkSummary).toHaveBeenLastCalledWith({ from: "2026-09-23", to: "2026-12-21", scope: "all" });
  });

  it("a role nobody holds points to Members", async () => {
    mount({ scope: "r-desk", initial: { ...SUMMARY, logins: [] } });
    expect(text()).toContain("Nobody holds Desk yet.");
    await press(button("Open Members"));
    expect(h.onShowMembers).toHaveBeenCalledTimes(1);
  });

  it("no Staff profiles anywhere points to Staff profiles", async () => {
    const none = {
      ...SUMMARY,
      totals: { results: 0, profilesActive: 0, measuredByStaff: 0, measuredByCustomer: 0, built: 0, nobodyChosen: 0 },
      logins: [{ ...SUMMARY.logins[2]! }],
    };
    mount({ initial: none });
    expect(text()).toContain("No Staff profiles yet. Add the people who work under each login first.");
    await press(button("Open Staff profiles"));
    expect(h.onShowProfiles).toHaveBeenCalledTimes(1);
  });
});

describe("the role in view is deleted elsewhere", () => {
  const DESK_ONLY: StaffWorkSummary = {
    ...SUMMARY,
    totals: { results: 7, profilesActive: 2, measuredByStaff: 3, measuredByCustomer: 4, built: 5, nobodyChosen: 2 },
    logins: [SUMMARY.logins[0]!],
  };
  const WITHOUT_DESK = ROLES.filter((r) => r.id !== "r-desk");
  const onViewChange = vi.fn();

  function show(roles: RoleRow[], lens: RolesLens = "work") {
    if (!root) {
      const host = document.createElement("div");
      document.body.append(host);
      root = createRoot(host);
    }
    act(() =>
      root!.render(
        <RolesTab
          actor={OWNER}
          roles={roles}
          members={MEMBERS}
          profiles={[]}
          canEditRoles
          canSeeStaffWork
          initialView={{ scope: "r-desk", lens, profile: null }}
          initialStaffWork={lens === "work" ? DESK_ONLY : null}
          setRoles={() => {}}
          onShowMembers={h.onShowMembers}
          onShowProfiles={h.onShowProfiles}
          onViewChange={onViewChange}
        />,
      ),
    );
  }

  const railCurrent = () => document.querySelector('nav[aria-label="Roles"] [aria-current="true"]')?.textContent ?? null;
  const heading = () => document.querySelector("h2")?.textContent ?? null;

  beforeEach(() => onViewChange.mockReset());

  it("Staff work falls back to All roles: the rail, header, summary and profile agree, and All roles is loaded", async () => {
    window.history.replaceState(null, "", "/en-sg/settings/users?tab=roles&role=r-desk&show=work");
    show(ROLES);
    expect(railCurrent()).toMatch(/^Desk/);
    expect(heading()).toBe("Desk");
    expect(text()).toContain("Results worked on7by 2 Staff profiles");
    await press(button("Open Amy's Results"));
    expect(document.querySelector("h3")!.textContent).toBe("Amy");

    show(WITHOUT_DESK);
    await settle();

    expect(h.loadStaffWorkSummary).toHaveBeenCalledTimes(1);
    expect(h.loadStaffWorkSummary).toHaveBeenLastCalledWith({ from: "2026-11-22", to: "2026-12-21", scope: "all" });
    expect(railCurrent()).toMatch(/^All roles/);
    expect(heading()).toBe("All roles");
    expect(text()).toContain("2 roles · 0 Members · 0 Staff profiles");
    expect(document.querySelector("h3")).toBeNull();
    expect(text()).toContain("Results worked on9by 3 Staff profiles");
    expect(text()).not.toContain("Results worked on7");
    expect([...document.querySelectorAll('th[scope="rowgroup"]')].map((th) => th.textContent)).toEqual([
      "studio@example.comDeskShared login · 3 profiles",
      "priya@example.comLeadPersonal login",
    ]);
    const url = new URL(window.location.href);
    expect(url.searchParams.has("role")).toBe(false);
    expect(url.searchParams.get("show")).toBe("work");
    expect(onViewChange).toHaveBeenLastCalledWith({ scope: "all", lens: "work" });
  });

  it("while another page tab owns the URL, the fallback leaves that URL alone and still tells the page", async () => {
    window.history.replaceState(null, "", "/en-sg/settings/users?tab=members");
    show(ROLES);
    show(WITHOUT_DESK);
    await settle();
    expect(window.location.search).toBe("?tab=members");
    expect(onViewChange).toHaveBeenLastCalledWith({ scope: "all", lens: "work" });
    expect(h.loadStaffWorkSummary).toHaveBeenLastCalledWith({ from: "2026-11-22", to: "2026-12-21", scope: "all" });
  });

  it("on Access it shows All roles and loads nothing until Staff work opens, then loads All roles", async () => {
    show(ROLES, "access");
    expect(heading()).toBe("Desk");
    show(WITHOUT_DESK, "access");
    await settle();
    expect(heading()).toBe("All roles");
    expect(text()).toContain("Compare what each role can open and change.");
    expect(h.loadStaffWorkSummary).not.toHaveBeenCalled();
    expect(onViewChange).toHaveBeenLastCalledWith({ scope: "all", lens: "access" });
    await openLens("Staff work");
    expect(h.loadStaffWorkSummary).toHaveBeenCalledTimes(1);
    expect(h.loadStaffWorkSummary).toHaveBeenLastCalledWith({ from: "2026-11-22", to: "2026-12-21", scope: "all" });
  });
});
