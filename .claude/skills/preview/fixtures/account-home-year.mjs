// Your pillow year (PRD-account-home slice 08) on the account home's sample
// account (account-home.mjs), as the PRD's mockups draw it:
//
//   preview shoot --scenario account-home /account
//
//  - Jamie ticked the cover sheets on the Friday the Premium Mpillow arrived
//    (Mum's Basic Mpillow only, +1) and that Friday's pillow cases (+2), then
//    the sheets on the next two Fridays for both pillows (+2 each); the Friday
//    after moved on, and this week's sheets and cases are open;
//  - every wash of that first month was ticked, so it paid the month (+5);
//  - a night's sleep was logged every night from 25 days ago to 3 days ago
//    (+1 each), so last night is still to log;
//  - Jamie sent a review of Mum's Basic Mpillow 3 days ago, waiting for our
//    check;
//  - check-up reminders are on, every 12 months (the fee is slide-in-pages.mjs's
//    re-adjustment price).
//
// The activity points add up with account-home.mjs's to the mockup's 344
// usable: 279 + 30 + 35. The nights are ledger rows only: the sleep log
// (sleep_nights) is slice 05's fixture.
//
// Made-up people, dates and figures.

import { ACCOUNT_HOME_PEOPLE, homeCandidates, homeLedger, isAccountHome } from "./account-home.mjs";

// product-page-reviews.mjs's Basic Mpillow.
const BASIC_PRODUCT = "00000000-0000-4000-8000-0000000000c2";
const REVIEW = "00000000-0000-4000-8000-0000000a4c01";

const DAY = 86_400_000;
const sgtDay = (t) => new Date(t + 8 * 3_600_000).toISOString().slice(0, 10);
const atSgt = (day, time) => new Date(`${day}T${time}:00+08:00`).toISOString();
const shift = (day, days) => sgtDay(Date.parse(`${day}T12:00:00+08:00`) + days * DAY);
const isThirdWeekday = (day) => Number(day.slice(8, 10)) >= 15 && Number(day.slice(8, 10)) <= 21;

export default function accountHomeYear({ scenario, now }) {
  if (!isAccountHome(scenario)) return {};
  const pillows = scenario === ACCOUNT_HOME_PEOPLE ? 3 : 2;
  const earn = homeLedger(now).find((e) => e.kind === "earn");
  const jamie = earn.customer_id;
  const oldOrder = earn.order_id;
  const delivered = sgtDay(Date.parse(homeCandidates(now)[0].delivered_at));
  const today = sgtDay(now.getTime());

  const ticks = [
    { task: "sheets", dueOn: delivered, pillows: 1, each: 1 },
    ...(isThirdWeekday(delivered) ? [{ task: "case", dueOn: delivered, pillows: 1, each: 2 }] : []),
    { task: "sheets", dueOn: shift(delivered, 7), pillows, each: 1 },
    { task: "sheets", dueOn: shift(delivered, 14), pillows, each: 1 },
  ];
  const entry = (id, kind, points, activityKey, createdAt, note = null) => ({
    id,
    customer_id: jamie,
    kind,
    points,
    order_id: null,
    refund_id: null,
    note,
    created_by_profile_id: null,
    milestone: null,
    activity_key: activityKey,
    created_at: createdAt,
  });
  const careEntries = ticks.map((t, i) =>
    entry(`pts-year-care-${i + 1}`, "care_done", t.each * t.pillows, `${t.task}:${t.dueOn}`, atSgt(t.dueOn, "20:00"), `Wash ${t.task}, ${t.dueOn}, ${t.pillows} pillows`),
  );
  const firstMonth = delivered.slice(0, 7);
  const lastTickOfMonth = ticks.filter((t) => t.dueOn.startsWith(firstMonth)).at(-1);
  const nights = Array.from({ length: 23 }, (_, i) => shift(today, -25 + i));

  return {
    tables: {
      care_ticks: ticks.map((t, i) => ({
        id: `00000000-0000-4000-8000-0000000a4d0${i + 1}`,
        customer_id: jamie,
        task: t.task,
        due_on: t.dueOn,
        pillows: t.pillows,
        points_ledger_id: careEntries[i].id,
        created_at: atSgt(t.dueOn, "20:00"),
      })),
      points_ledger: [
        ...careEntries,
        entry("pts-year-month-1", "care_month", 5, firstMonth, atSgt(lastTickOfMonth.dueOn, "20:01"), `Every wash of ${firstMonth}`),
        ...nights.map((night, i) => entry(`pts-year-sleep-${i + 1}`, "sleep_logged", 1, night, atSgt(shift(night, 1), "07:30"))),
      ],
      product_reviews: [
        {
          id: REVIEW,
          product_id: BASIC_PRODUCT,
          customer_id: jamie,
          order_id: oldOrder,
          author_name: "Jamie L.",
          rating: 4,
          title: "The height is right for Mum",
          body: "Mum says the height is right and the pillow stays cool. Sample words for the preview.",
          status: "pending",
          store_reply: null,
          store_reply_at: null,
          store_reply_by_name: null,
          telegram_chat_id: null,
          telegram_message_id: null,
          created_at: atSgt(shift(today, -3), "21:10"),
          updated_at: atSgt(shift(today, -3), "21:10"),
        },
      ],
      site_settings: [
        { key: "checkup_reminders_enabled", value: "true" },
        { key: "checkup_months", value: "12" },
      ],
    },
  };
}
