import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";

import { isLoggableNight, loggableNights, sleepTimesError, sleptMinutes, SleepLogSchema } from "../nights";
import { deleteSleepNights, loadSleepNights } from "../server";

describe("the nights a Customer can log", () => {
  it("are last night and the night before, by the evening the night began", () => {
    expect(loggableNights("2026-12-18")).toEqual(["2026-12-17", "2026-12-16"]);
    expect(loggableNights("2027-01-01")).toEqual(["2026-12-31", "2026-12-30"]);
    expect(isLoggableNight("2026-12-17", "2026-12-18")).toBe(true);
    expect(isLoggableNight("2026-12-16", "2026-12-18")).toBe(true);
    expect(isLoggableNight("2026-12-18", "2026-12-18")).toBe(false);
    expect(isLoggableNight("2026-12-15", "2026-12-18")).toBe(false);
  });

  it("count the time slept across midnight", () => {
    expect(sleptMinutes("23:30", "07:15")).toBe(465);
    expect(sleptMinutes("23:30", "07:00") / 60).toBe(7.5);
    expect(sleptMinutes("01:00", "08:00")).toBe(420);
  });

  it("refuse a wake time before bedtime on the same evening, and no time slept at all", () => {
    const log = (bedtime: string, wokeAt: string) => SleepLogSchema.safeParse({ night: "2026-12-17", bedtime, wokeAt, feel: null });
    expect(log("23:30", "07:00").success).toBe(true);
    expect(log("21:00", "13:00").success).toBe(true);
    expect(sleepTimesError("23:30", "22:00")).toBe("That's more than 16 hours of sleep. Check bedtime and woke up.");
    expect(log("23:30", "22:00").error?.issues).toEqual([expect.objectContaining({ path: ["wokeAt"], message: sleepTimesError("23:30", "22:00") })]);
    expect(log("21:00", "13:01").success).toBe(false);
    expect(log("23:30", "23:30").success).toBe(false);
  });

  it("take a 24-hour time and one of three feels, or none", () => {
    expect(SleepLogSchema.safeParse({ night: "2026-12-17", bedtime: "23:30", wokeAt: "07:15", feel: null }).success).toBe(true);
    expect(SleepLogSchema.safeParse({ night: "2026-12-17", bedtime: "23:30", wokeAt: "07:15", feel: "just_right" }).success).toBe(true);
    expect(SleepLogSchema.safeParse({ night: "2026-12-17", bedtime: "24:00", wokeAt: "07:15", feel: null }).success).toBe(false);
    expect(SleepLogSchema.safeParse({ night: "2026-12-17", bedtime: "23:30", wokeAt: "7:15", feel: null }).success).toBe(false);
    expect(SleepLogSchema.safeParse({ night: "2026-12-17", bedtime: "23:30", wokeAt: "07:15", feel: "soft" }).success).toBe(false);
  });
});

const ME = "c-1";
const db = (): FakeDb => ({
  sleep_nights: [
    { customer_id: ME, night: "2026-12-15", bedtime: "23:00:00", woke_at: "07:00:00", feel: null },
    { customer_id: ME, night: "2026-12-17", bedtime: "22:45:00", woke_at: "06:30:00", feel: "too_high" },
    { customer_id: ME, night: "2026-12-16", bedtime: "23:15:00", woke_at: "07:10:00", feel: "nonsense" },
    { customer_id: "c-2", night: "2026-12-17", bedtime: "21:00:00", woke_at: "05:00:00", feel: "too_low" },
  ],
  points_ledger: [{ customer_id: ME, kind: "sleep_logged", activity_key: "2026-12-17", points: 1 }],
});
const admin = (d: FakeDb) => fakeSupabaseAdmin(d) as unknown as SupabaseClient;

describe("loadSleepNights", () => {
  it("reads the Customer's newest nights, as HH:MM", async () => {
    expect(await loadSleepNights(admin(db()), ME, 2)).toEqual([
      { night: "2026-12-17", bedtime: "22:45", wokeAt: "06:30", feel: "too_high" },
      { night: "2026-12-16", bedtime: "23:15", wokeAt: "07:10", feel: null },
    ]);
  });
});

describe("deleteSleepNights", () => {
  it("deletes every night of the Customer's and nothing else", async () => {
    const d = db();
    await deleteSleepNights(admin(d), ME);
    expect(d.sleep_nights!.map((n) => n.customer_id)).toEqual(["c-2"]);
    expect(d.points_ledger).toHaveLength(1);
  });
});
