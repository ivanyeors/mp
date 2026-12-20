import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import { codeOf } from "@/lib/crm/__tests__/import-closure";
import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";

import { activityAmounts, grantVisitAttended, NO_ACTIVITY_POINTS, readActivityHistory } from "../activity";
import { ACTIVITY_KINDS, POINTS_KIND_LABEL } from "../kinds";
import { POINTS_DEFAULTS } from "../settings";

function sourceFiles(dir: string): string[] {
  const full = join(process.cwd(), dir);
  if (!existsSync(full)) return [];
  return readdirSync(full).flatMap((name) => {
    if (name === "__tests__" || name === "node_modules" || name.startsWith(".")) return [];
    const child = join(dir, name);
    if (statSync(join(process.cwd(), child)).isDirectory()) return sourceFiles(child);
    return /\.(ts|tsx|mts)$/.test(name) && !/\.(test|spec|check)\.tsx?$/.test(name) ? [child] : [];
  });
}

const APP_FILES = ["app", "lib", "components", "scripts", "hooks"].flatMap(sourceFiles);
const filesMatching = (re: RegExp) => APP_FILES.filter((f) => re.test(codeOf(f))).sort();

describe("one writer per activity kind", () => {
  it.each([
    ["record_care_tick", "lib/care/server.ts"],
    ["grant_care_month", "lib/care/server.ts"],
    ["log_sleep_night", "lib/sleep/server.ts"],
    ["grant_visit_attended", "lib/points/activity.ts"],
    ["approve_shop_review", "lib/reviews/shop-reviews.ts"],
    ["grant_google_review_linked", "lib/crm/google-review-links.ts"],
  ])("calls %s from %s only", (fn, file) => {
    expect(filesMatching(new RegExp(`["']${fn}["']`))).toEqual([file]);
  });

  it("pays a review only inside approve_shop_review, never by calling grant_review_checked on its own", () => {
    expect(filesMatching(/["']grant_review_checked["']/)).toEqual([]);
  });

  it("never writes points_ledger, care_ticks or sleep_nights directly", () => {
    expect(filesMatching(/from\(\s*["'](points_ledger|care_ticks)["']\s*\)\s*\.\s*(insert|upsert|update|delete)\b/)).toEqual([]);
    expect(filesMatching(/from\(\s*["']sleep_nights["']\s*\)\s*\.\s*(insert|upsert|update)\b/)).toEqual([]);
  });

  it("reads the sleep log in one module, which no Staff page or route reaches", () => {
    expect(filesMatching(/["']sleep_nights["']/)).toEqual(["lib/sleep/server.ts"]);
    const importers = filesMatching(/["']@\/lib\/sleep\/server["']/);
    expect(importers).toContain("app/[lang]/account/activity-actions.ts");
    expect(importers.filter((f) => !f.startsWith("app/[lang]/account/"))).toEqual([]);
  });

  it("writes a Google review claim in one module", () => {
    expect(filesMatching(/from\(\s*["']google_review_claims["']\s*\)\s*\.\s*(insert|upsert|update)\b/)).toEqual([
      "lib/reviews/account-reviews.ts",
    ]);
  });

  it("labels every new kind for the Staff points history", () => {
    for (const k of ACTIVITY_KINDS) expect(POINTS_KIND_LABEL[k]).toBeTruthy();
    expect(Object.values(POINTS_KIND_LABEL).join(" ")).not.toMatch(/streak|missed|overdue|late|score/i);
  });
});

describe("activityAmounts", () => {
  const on = { ...POINTS_DEFAULTS, enabled: true };

  it("is the eight amounts while Points is on", () => {
    expect(activityAmounts(on, { partner: false })).toEqual({
      careSheets: 1,
      careCase: 2,
      careWhole: 5,
      careMonth: 5,
      sleepNight: 1,
      visit: 50,
      review: 100,
      googleReview: 50,
    });
  });

  it("is nothing for a partner or while Points is off", () => {
    expect(activityAmounts(on, { partner: true })).toEqual(NO_ACTIVITY_POINTS);
    expect(activityAmounts({ ...on, enabled: false }, { partner: false })).toEqual(NO_ACTIVITY_POINTS);
    expect(Object.values(NO_ACTIVITY_POINTS).every((v) => v === 0)).toBe(true);
  });
});

const ME = "c-1";

function ledgerDb(): FakeDb {
  return {
    points_ledger: [
      { id: "1", customer_id: ME, kind: "care_done", points: 3, activity_key: "sheets:2026-12-18", note: "Cover sheets", created_at: "2026-12-18T02:00:00.000Z", created_by_profile_id: "staff-1" },
      { id: "2", customer_id: ME, kind: "earn", points: 40, activity_key: null, note: null, created_at: "2026-12-17T02:00:00.000Z" },
      { id: "3", customer_id: ME, kind: "sleep_logged", points: 1, activity_key: "2026-12-16", note: "23:00 to 07:00", created_at: "2026-12-17T01:00:00.000Z" },
      { id: "4", customer_id: ME, kind: "visit_attended", points: 50, activity_key: "b-1", note: "Re-adjustment visit", created_at: "2026-10-01T01:00:00.000Z" },
      { id: "5", customer_id: "c-2", kind: "care_done", points: 1, activity_key: "sheets:2026-12-18", note: null, created_at: "2026-12-18T02:00:00.000Z" },
    ],
  };
}

describe("readActivityHistory", () => {
  it("reads the Customer's own activity rows since a date, newest first, with no Staff fields", async () => {
    const rows = await readActivityHistory(fakeSupabaseAdmin(ledgerDb()) as unknown as SupabaseClient, ME, new Date("2026-12-01T00:00:00Z"));
    expect(rows).toEqual([
      { id: "1", kind: "care_done", points: 3, activityKey: "sheets:2026-12-18", note: "Cover sheets", createdAt: "2026-12-18T02:00:00.000Z" },
      { id: "3", kind: "sleep_logged", points: 1, activityKey: "2026-12-16", note: null, createdAt: "2026-12-17T01:00:00.000Z" },
    ]);
  });
});

describe("the grant Staff's Attended calls", () => {
  it("returns the points written", async () => {
    const rpc = vi.fn(async () => ({ data: 50, error: null }));
    const admin = { rpc } as unknown as SupabaseClient;
    expect(await grantVisitAttended(admin, "b-1")).toBe(50);
    expect(rpc.mock.calls).toEqual([["grant_visit_attended", { p_booking_id: "b-1" }]]);
  });

  it("logs a failure and returns 0, never throws", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = { rpc: async () => ({ data: null, error: { message: "boom" } }) } as unknown as SupabaseClient;
    const throwing = { rpc: () => Promise.reject(new Error("network")) } as unknown as SupabaseClient;
    expect(await grantVisitAttended(failing, "b-1")).toBe(0);
    expect(await grantVisitAttended(throwing, "b-2")).toBe(0);
    expect(error.mock.calls).toEqual([
      ["[points] grant_visit_attended failed", "boom"],
      ["[points] grant_visit_attended failed", "network"],
    ]);
    error.mockRestore();
  });
});

describe("the migration", () => {
  const sql = readFileSync(join(process.cwd(), "supabase/migrations/20261219120000_points_activity.sql"), "utf8").replace(/--.*$/gm, "");

  it.each(["record_care_tick", "grant_care_month", "log_sleep_night", "grant_visit_attended", "grant_review_checked", "grant_google_review_linked"])(
    "lets only the service role run %s",
    (fn) => {
      expect(sql).toMatch(new RegExp(`revoke execute on function public\\.${fn}\\([^)]*\\) from public, anon, authenticated;`));
      expect(sql).toMatch(new RegExp(`grant execute on function public\\.${fn}\\([^)]*\\) to service_role;`));
    },
  );

  it("grants nothing on the new tables to anon or authenticated", () => {
    expect(sql).not.toMatch(/grant [^;]* on (table )?(public\.)?(care_ticks|sleep_nights|google_review_claims)[^;]* to [^;]*(anon|authenticated)/i);
  });
});
