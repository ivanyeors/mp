// The care calendar on the account home (PRD-account-home slice 04), on the
// sample account of account-home.mjs:
//
//   preview shoot --scenario account-home /account
//
// Jamie washes on the default wash day, Friday. Mum's Basic Mpillow has been
// due since late August; Jamie's own Premium Mpillow arrived on the Friday
// about four weeks ago, so it is due from the Friday after. The ticks follow
// the PRD's sample (run on Sat 19 Dec 2026 they are exactly its dates):
//
//  - cover sheets on the arrival Friday (Mum's pillow only, +1) and the two
//    Fridays after it (both pillows, +2 each);
//  - pillow cases on the third Friday of that month (Mum's pillow only, +2);
//  - nothing after that, so last Friday's sheets have moved on, and this
//    month's sheets and cases are due.
//
// Each tick's care_done row is in points_ledger with its activity_key, so the
// calendar shows what it earned and points.mjs counts it in the balance. The
// month bonus and the sleep nights belong to the slices that show them.
//
// Made-up dates and figures.

import { ACCOUNT_HOME } from "./account-home.mjs";

const JAMIE = "cust-preview-owner";
const FRIDAY = 5;
const DAY = 86_400_000;

const sgtDay = (t) => new Date(t + 8 * 3_600_000).toISOString().slice(0, 10);
const shift = (day, days) => sgtDay(Date.parse(`${day}T12:00:00+08:00`) + days * DAY);
const sgtWeekday = (day) => new Date(`${day}T12:00:00+08:00`).getUTCDay();
const atSgt = (day, time) => new Date(`${day}T${time}:00+08:00`).toISOString();

function nearestBefore(day, weekday) {
  let d = day;
  while (sgtWeekday(d) !== weekday) d = shift(d, -1);
  return d;
}

function thirdFriday(day) {
  let d = `${day.slice(0, 7)}-01`;
  while (sgtWeekday(d) !== FRIDAY) d = shift(d, 1);
  return shift(d, 14);
}

export default function accountHomeCare({ scenario, now }) {
  if (scenario !== ACCOUNT_HOME) return {};
  const today = sgtDay(now.getTime());
  // The same arrival Friday as account-home.mjs's MP-10482.
  const arrived = nearestBefore(shift(today, -28), FRIDAY);
  const caseDay = thirdFriday(arrived);
  const washes = [
    { task: "sheets", dueOn: arrived, pillows: 1, each: 1 },
    { task: "sheets", dueOn: shift(arrived, 7), pillows: 2, each: 1 },
    { task: "sheets", dueOn: shift(arrived, 14), pillows: 2, each: 1 },
    ...(caseDay <= shift(arrived, 14) && caseDay < today ? [{ task: "case", dueOn: caseDay, pillows: caseDay > arrived ? 2 : 1, each: 2 }] : []),
  ];

  const ids = washes.map((_, i) => `00000000-0000-4000-8000-0000000ca${String(i + 1).padStart(3, "0")}`);
  return {
    tables: {
      care_ticks: washes.map((w, i) => ({
        id: `00000000-0000-4000-8000-0000000c7${String(i + 1).padStart(3, "0")}`,
        customer_id: JAMIE,
        task: w.task,
        due_on: w.dueOn,
        pillows: w.pillows,
        points_ledger_id: ids[i],
        created_at: atSgt(w.dueOn, "21:00"),
      })),
      points_ledger: washes.map((w, i) => ({
        id: ids[i],
        customer_id: JAMIE,
        kind: "care_done",
        points: w.each * w.pillows,
        activity_key: `${w.task}:${w.dueOn}`,
        order_id: null,
        refund_id: null,
        note: `Wash ${w.task}, ${w.dueOn}, ${w.pillows} ${w.pillows === 1 ? "pillow" : "pillows"}`,
        created_by_profile_id: null,
        milestone: null,
        created_at: atSgt(w.dueOn, "21:00"),
      })),
    },
  };
}
