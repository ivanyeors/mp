// The Sleep log tile of the account home (PRD-account-home slice 05) on the
// sample account (account-home.mjs): Jamie logged six nights, up to three
// nights ago, and the pillow felt too high on the last three of them, so the
// tile shows the firmness nudge with Jamie's booked re-adjustment. Last night
// and the night before are not logged yet, so the form offers both with +1.
// The nights match the sleep_logged ledger rows in account-home-year.mjs,
// which end three nights ago.
//
//   preview shoot --scenario account-home /account
//   preview shoot --scenario account-home /account --click "Delete sleep log" --click "Delete"
//
// The second shot deletes the log and shows the tile with no nights.
//
// Only the private sleep_nights rows: the points those nights earned are
// activity rows in the ledger, which the Earn section's fixture owns.
// Made-up nights and times.

import { isAccountHome } from "./account-home.mjs";

const JAMIE = "cust-preview-owner";
const DAY = 86_400_000;

const sgtDay = (t) => new Date(t + 8 * 3_600_000).toISOString().slice(0, 10);
const atSgt = (day, time) => new Date(`${day}T${time}:00+08:00`).toISOString();

const NIGHTS = [
  { daysAgo: 8, bedtime: "23:00", wokeAt: "06:25", feel: "just_right" },
  { daysAgo: 7, bedtime: "22:50", wokeAt: "06:55", feel: "just_right" },
  { daysAgo: 6, bedtime: "23:20", wokeAt: "06:55", feel: null },
  { daysAgo: 5, bedtime: "23:40", wokeAt: "06:30", feel: "too_high" },
  { daysAgo: 4, bedtime: "23:15", wokeAt: "06:27", feel: "too_high" },
  { daysAgo: 3, bedtime: "23:45", wokeAt: "06:15", feel: "too_high" },
];

export default function accountHomeSleep({ scenario, now }) {
  if (!isAccountHome(scenario)) return {};
  return {
    tables: {
      sleep_nights: NIGHTS.map(({ daysAgo, bedtime, wokeAt, feel }) => {
        const night = sgtDay(now.getTime() - daysAgo * DAY);
        const loggedAt = atSgt(sgtDay(now.getTime() - (daysAgo - 1) * DAY), "07:30");
        return {
          customer_id: JAMIE,
          night,
          bedtime: `${bedtime}:00`,
          woke_at: `${wokeAt}:00`,
          feel,
          created_at: loggedAt,
          updated_at: loggedAt,
        };
      }),
    },
  };
}
