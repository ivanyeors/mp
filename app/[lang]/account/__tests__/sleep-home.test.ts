import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";

import { loadSleepHome } from "../sleep-home";

vi.mock("@/lib/points/activity", () => ({
  readActivityAmounts: () =>
    Promise.resolve({ careSheets: 1, careCase: 2, careWhole: 5, careMonth: 5, sleepNight: 1, visit: 50, review: 100, googleReview: 50 }),
}));

const ME = "c-1";
const TODAY = "2026-12-19";

describe("loadSleepHome", () => {
  const db = (): FakeDb => ({
    sleep_nights: [
      { customer_id: ME, night: "2026-12-18", bedtime: "23:30:00", woke_at: "07:00:00", feel: "too_high" },
      { customer_id: "c-2", night: "2026-12-17", bedtime: "21:00:00", woke_at: "05:00:00", feel: "too_low" },
    ],
    points_ledger: [
      { customer_id: ME, kind: "sleep_logged", activity_key: "2026-12-18", points: 1 },
      { customer_id: ME, kind: "sleep_logged", activity_key: "2026-12-10", points: 1 },
      { customer_id: ME, kind: "care_done", activity_key: "2026-12-17", points: 2 },
      { customer_id: "c-2", kind: "sleep_logged", activity_key: "2026-12-17", points: 1 },
    ],
  });

  it("reads the Customer's own nights, the night amount and which loggable nights are paid, on the Singapore day", async () => {
    const admin = fakeSupabaseAdmin(db()) as unknown as SupabaseClient;
    expect(await loadSleepHome(admin, ME, new Date("2026-12-18T16:30:00Z"))).toEqual({
      today: TODAY,
      nights: [{ night: "2026-12-18", bedtime: "23:30", wokeAt: "07:00", feel: "too_high" }],
      perNight: 1,
      paidNights: ["2026-12-18"],
    });
  });
});
