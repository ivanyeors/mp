// Loyalty points (ADR 0030): switched on and launched 60 days ago, with the
// seeded ladder, so the Profile shows a live Points card, Settings → Discounts
// shows the settings and what points cost, and a Customer's page shows their
// Points card. Points never expire (2026-10-31), so nothing here carries a
// date beyond when points become usable. Every name, order and figure is made
// up.
//
// Two Customers hold points: the signed-in preview user ("Jamie", reviews.mjs,
// for /account) and Mei, a uuid so the Staff endpoint takes her:
// /settings/customers/00000000-0000-4000-8000-0000000000c7.
//
// Mei's paid shop Order MP2003 used a code and points together (S$10 + 1,000
// points off a S$120 Slope Mattress, S$10.88 shipping, S$110.88 paid), for the
// confirmation page's separate Discount and Points used lines:
// /shop/checkout/confirmation?order_number=MP2003&session_id=cs_preview_points
//
// Scenarios, for the Profile's Points card (/account):
//  - `--scenario points-bonus-only`: Jamie holds a Welcome bonus and Flower
//    points and has earned nothing from orders, so the balance is 1,004 while
//    the milestone bar is empty.
//  - `--scenario points-soon`: the launch is 30 days away, so the Profile
//    shows the "Coming soon" card with the empty ladder.
//  - by default Jamie has usable points and two Orders not usable yet: a shop
//    Order and the customisation Order MP-20488 (customer-pillows.mjs), so the
//    card's total is usable plus not usable yet.
//  - `--scenario points-usable-only`: nothing on its way, only usable points.
//  - `--scenario points-none`: Jamie has no points at all.
//  - `--scenario account-home` (and `account-home-people`): Jamie's points are account-home.mjs's.

import { homeCandidates, homeLedger, isAccountHome } from "./account-home.mjs";

export const POINTS_CUSTOMER = "00000000-0000-4000-8000-0000000000c7";
const JAMIE = "cust-preview-owner";
const POINTS_ORDER = "0f0f0f0f-0000-4000-8000-000000002003";

export default function points({ scenario, now }) {
  const ago = (days) => new Date(now.getTime() - days * 86_400_000).toISOString();
  const entry = (id, customer_id, kind, points, days, extra = {}) => ({
    id,
    customer_id,
    kind,
    points,
    order_id: null,
    refund_id: null,
    note: null,
    created_by_profile_id: null,
    milestone: null,
    created_at: ago(days),
    ...extra,
  });

  const bonusOnly = scenario === "points-bonus-only";
  const usableOnly = scenario === "points-usable-only";
  const none = scenario === "points-none";
  const home = isAccountHome(scenario);
  const jamie = home
    ? homeLedger(now, scenario)
    : none
    ? []
    : bonusOnly
    ? [entry("pts-j-1", JAMIE, "welcome_bonus", 1000, 3, { welcome_step: 1 }), entry("pts-j-2", JAMIE, "explore_flower", 4, 2)]
    : [
        entry("pts-j-1", JAMIE, "earn", 1170, 40, { order_id: "pts-order-j1" }),
        entry("pts-j-2", JAMIE, "milestone_bonus", 100, 40, { milestone: 1, note: "Milestone 1: 1,000 points earned from orders" }),
        entry("pts-j-3", JAMIE, "spend", -500, 20, { order_id: "pts-order-j2" }),
        entry("pts-j-4", JAMIE, "earn", 600, 6, { order_id: "pts-order-j2" }),
      ];

  const ledger = [
    // ADR 0030 (2026-11-08): Mei was imported from Shopify, and given points for what she spent there.
    entry("pts-m-0", POINTS_CUSTOMER, "past_purchases", 458, 58, {
      note: "S$458.00 spent on the old shop",
      created_by_profile_id: "00000000-0000-4000-8000-0000000000a5",
    }),
    ...jamie,
    entry("pts-m-1", POINTS_CUSTOMER, "claim_bonus", 1000, 55),
    entry("pts-m-2", POINTS_CUSTOMER, "earn", 870, 30, { order_id: "pts-order-m1" }),
    entry("pts-m-3", POINTS_CUSTOMER, "adjust", 300, 12, { note: "Goodwill: late delivery" }),
    entry("pts-m-4", POINTS_CUSTOMER, "spend", -1000, 9, { order_id: "pts-order-m2" }),
    entry("pts-m-5", POINTS_CUSTOMER, "spend_release", 1000, 8, { order_id: "pts-order-m2" }),
    entry("pts-m-6", POINTS_CUSTOMER, "spend", -1000, 1, { order_id: POINTS_ORDER }),
    // ADR 0065: Mei said who a pillow on an earlier order is for.
    entry("pts-m-7", POINTS_CUSTOMER, "pillow_named", 10, 0, { order_id: "pts-order-m1", note: "Order MP-20388, unit 2" }),
    // ADR 0070: Mei looked after her pillows, logged a night, came to a visit and had a review approved.
    entry("pts-m-8", POINTS_CUSTOMER, "care_done", 2, 0, { activity_key: "sheets:2026-12-18", note: "Cover sheets, 18 Dec 2026, 2 pillows" }),
    entry("pts-m-9", POINTS_CUSTOMER, "sleep_logged", 1, 0, { activity_key: "2026-12-17" }),
    entry("pts-m-10", POINTS_CUSTOMER, "visit_attended", 50, 0, { activity_key: "pts-booking-m1", note: "Re-adjustment visit, Premium Mpillow · Size M" }),
    entry("pts-m-11", POINTS_CUSTOMER, "review_checked", 100, 0, { activity_key: "pts-product-premium", note: "Review of the Premium Mpillow" }),
  ];

  const candidates = [
    ...(home
      ? homeCandidates(now)
      : bonusOnly || usableOnly || none
      ? []
      : [
          { order_id: "pts-order-j3", customer_id: JAMIE, order_number: "MP-20417", paid_at: ago(9), delivered_at: ago(5), base: 180, points: 540, release_at: ago(5 - 30) },
          // The customisation Order MP-20488 (customer-pillows.mjs), handed over 8 days ago.
          { order_id: "00000000-0000-4000-8000-00000000b001", customer_id: JAMIE, order_number: "MP-20488", paid_at: ago(12), delivered_at: ago(8), base: 580, points: 580, release_at: ago(8 - 30) },
        ]),
    { order_id: "pts-order-m3", customer_id: POINTS_CUSTOMER, order_number: "MP-20431", paid_at: ago(2), delivered_at: null, base: 89, points: 267, release_at: null },
  ];

  const sum = (rows, test = () => true) => rows.filter(test).reduce((n, r) => n + r.points, 0);
  const held = (customerId) => sum(ledger, (r) => r.customer_id === customerId);
  const pending = (customerId) => sum(candidates, (r) => r.customer_id === customerId);

  return {
    tables: {
      site_settings: [
        { key: "points_enabled", value: "true" },
        { key: "points_launch_at", value: ago(scenario === "points-soon" ? -30 : 60) },
        { key: "points_earn_per_dollar", value: "1" },
        { key: "points_min_redeem", value: "500" },
        { key: "points_max_share", value: "0.5" },
        { key: "points_claim_bonus", value: "1000" },
        { key: "points_claim_bonus_months", value: "3" },
        { key: "points_name_pillow", value: "10" },
        // ADR 0070: points for care, sleep, visits and reviews, at the seeded amounts.
        { key: "points_care_sheets", value: "1" },
        { key: "points_care_case", value: "2" },
        { key: "points_care_whole", value: "5" },
        { key: "points_care_month", value: "5" },
        { key: "points_sleep_night", value: "1" },
        { key: "points_visit", value: "50" },
        { key: "points_review", value: "100" },
        { key: "points_google_review", value: "50" },
        { key: "points_milestones", value: "1000:100,2500:300,5000:800,10000:2000" },
      ],
      points_ledger: ledger,
      orders: [
        {
          id: POINTS_ORDER,
          order_number: "MP2003",
          customer_id: POINTS_CUSTOMER,
          email: "mei.tan@example.test",
          phone: null,
          status: "confirmed",
          currency: "SGD",
          subtotal: 120,
          shipping_amount: 10.88,
          tax_amount: 0,
          // The code's S$10 and the points' S$10, together (ADR 0030).
          discount_amount: 20,
          coupon_id: null,
          coupon_code: "SAMPLE10",
          points_spent: 1000,
          points_discount: 10,
          total: 110.88,
          amount_captured: 110.88,
          amount_refunded: 0,
          shipping_address: { recipient: "Mei Tan", line1: "12 Example Road", city: "Singapore", postal_code: "000000", country: "SG" },
          billing_address: null,
          notes: null,
          payment_method: "stripe",
          payment_reference: "pi_preview_points",
          stripe_session_id: "cs_preview_points",
          paid_at: ago(1),
          needs_attention: false,
          locale: "en-US",
          created_at: ago(1),
          updated_at: ago(1),
        },
      ],
      order_items: [
        {
          id: "0f0f0f0f-1000-4000-8000-000000002031",
          order_id: POINTS_ORDER,
          kind: "goods",
          sku: "SLOPE-MATTRESS",
          product_title: "Slope Mattress",
          variant_title: null,
          quantity: 1,
          returned_quantity: 0,
          unit_price: 120,
          total_price: 120,
          unit_cost: 40,
          total_cost: 40,
          created_at: ago(1),
        },
      ],
      customers: [
        {
          id: POINTS_CUSTOMER,
          email: "mei.tan@example.test",
          first_name: "Mei",
          last_name: "Tan",
          // The mobile on her fitting record (fittings.mjs): the Customer page's WhatsApp and Call buttons need one.
          phone: "9123 0007",
          locale: "en-US",
          tags: ["side sleeper"],
          marketing_email: "subscribed",
          total_orders: 2,
          total_spent: 379,
          created_at: ago(400),
          updated_at: ago(2),
        },
      ],
    },
    views: {
      points_order_candidates: () => candidates,
      points_milestone_progress: () =>
        [JAMIE, POINTS_CUSTOMER].map((customer_id) => ({
          customer_id,
          earned: sum(ledger, (r) => r.customer_id === customer_id && (r.kind === "earn" || r.kind === "clawback")),
          granted: ledger.filter((r) => r.customer_id === customer_id && r.kind === "milestone_bonus").length,
        })),
      admin_points_summary: () => {
        const month = (r) => r.created_at >= ago(now.getUTCDate() - 1).slice(0, 10);
        const spent = (test) => -sum(ledger, (r) => (r.kind === "spend" || r.kind === "spend_release") && test(r));
        return [
          {
            outstanding_points: sum(ledger),
            pending_points: sum(candidates),
            spent_points: spent(() => true),
            spent_points_month: spent(month),
            clawed_back_points: 0,
            clawed_back_points_month: 0,
            earned_points: sum(ledger, (r) => r.kind === "earn"),
            claim_bonuses: ledger.filter((r) => r.kind === "claim_bonus").length,
            customers_with_entries: new Set(ledger.map((r) => r.customer_id)).size,
            milestone_bonuses: ledger.filter((r) => r.kind === "milestone_bonus").length,
            milestone_bonus_points: sum(ledger, (r) => r.kind === "milestone_bonus"),
            past_purchase_grants: ledger.filter((r) => r.kind === "past_purchases").length,
            past_purchase_points: sum(ledger, (r) => r.kind === "past_purchases"),
            welcome_bonuses: ledger.filter((r) => r.kind === "welcome_bonus").length,
            welcome_bonus_points: sum(ledger, (r) => r.kind === "welcome_bonus"),
            flower_points: sum(ledger, (r) => r.kind === "explore_flower"),
          },
        ];
      },
    },
    rpc: {
      // 20261108100100_past_purchase_points.sql: made-up customers still to be given points for past purchases.
      past_purchase_points_preview: () => [
        {
          customers: 412,
          points: 187730,
          spend: 187730.42,
          median: 430,
          largest: 4960,
          granted_customers: ledger.filter((r) => r.kind === "past_purchases").length,
          granted_points: sum(ledger, (r) => r.kind === "past_purchases"),
          partners_left_out: 2,
          earn_per_dollar: 1,
        },
      ],
      grant_past_purchase_points: ({ p_expect_customers, p_expect_points }) => [{ customers: p_expect_customers, points: p_expect_points }],
      // Summed from the live rows, so points granted during a run (a Welcome bonus, a flower) show in the balance.
      points_balance: ({ p_customer_id }, { tables }) => [
        { available: sum(tables?.points_ledger ?? ledger, (r) => r.customer_id === p_customer_id), pending: pending(p_customer_id) },
      ],
      is_partner_customer: () => false,
      // 20261021140000_points_spending.sql, its happy path and its balance check: Staff use a customer's points on
      // an order they make (ADR 0080).
      reserve_points: ({ p_customer_id, p_order_id, p_points }, { tables }) => {
        const rows = (tables.points_ledger ??= []);
        if (sum(rows, (r) => r.customer_id === p_customer_id) < p_points) return "insufficient";
        rows.push(entry(`pts-spend-${rows.length}`, p_customer_id, "spend", -p_points, 0, { order_id: p_order_id }));
        return "reserved";
      },
      // 20261219120000_points_activity.sql: each pays its kind once, by activity_key, at the amount saved.
      record_care_tick: ({ p_customer_id, p_task, p_due_on, p_pillows }, { tables }) => {
        const ticks = (tables.care_ticks ??= []);
        const days = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
        if (ticks.some((t) => t.customer_id === p_customer_id && t.task === p_task && days(t.due_on, p_due_on) < 7)) return 0;
        const tick = { id: `tick-${ticks.length + 1}`, customer_id: p_customer_id, task: p_task, due_on: p_due_on, pillows: p_pillows, points_ledger_id: null, created_at: new Date().toISOString() };
        ticks.push(tick);
        const amount = setting(tables, `points_care_${p_task}`, { sheets: 1, case: 2, whole: 5 }[p_task] ?? 0);
        const row = pay(tables, p_customer_id, "care_done", `${p_task}:${p_due_on}`, amount * p_pillows, `Wash ${p_task}, ${p_due_on}, ${p_pillows} pillows`);
        tick.points_ledger_id = row?.id ?? null;
        return row?.points ?? 0;
      },
      grant_care_month: ({ p_customer_id, p_month }, { tables }) =>
        pay(tables, p_customer_id, "care_month", p_month, setting(tables, "points_care_month", 5), `Every wash of ${p_month}`)?.points ?? 0,
      log_sleep_night: ({ p_customer_id, p_night, p_bedtime, p_woke_at, p_feel }, { tables }) => {
        const nights = (tables.sleep_nights ??= []);
        const at = new Date().toISOString();
        const held = nights.find((n) => n.customer_id === p_customer_id && n.night === p_night);
        if (held) Object.assign(held, { bedtime: p_bedtime, woke_at: p_woke_at, feel: p_feel ?? null, updated_at: at });
        else nights.push({ customer_id: p_customer_id, night: p_night, bedtime: p_bedtime, woke_at: p_woke_at, feel: p_feel ?? null, created_at: at, updated_at: at });
        return pay(tables, p_customer_id, "sleep_logged", p_night, setting(tables, "points_sleep_night", 1), null)?.points ?? 0;
      },
      grant_visit_attended: ({ p_booking_id }, { tables }) => {
        const b = (tables.readjustment_bookings ?? []).find((r) => r.id === p_booking_id);
        if (!b || b.status !== "attended" || !b.customer_id) return 0;
        return pay(tables, b.customer_id, "visit_attended", p_booking_id, setting(tables, "points_visit", 50), `Re-adjustment visit, ${b.product_label ?? ""}`)?.points ?? 0;
      },
      grant_review_checked: ({ p_review_id }, { tables }) => reviewChecked(tables, p_review_id),
      // 20261220020000_approve_shop_review.sql: moves the review into approved from one of p_from, then pays.
      approve_shop_review: ({ p_review_id, p_from }, { tables }) => {
        const r = (tables.product_reviews ?? []).find((x) => x.id === p_review_id);
        if (!r || r.status === "approved" || !p_from.includes(r.status)) return null;
        r.status = "approved";
        return reviewChecked(tables, p_review_id);
      },
      grant_google_review_linked: ({ p_customer_id }, { tables }) => {
        if (!(tables.customer_google_reviews ?? []).some((l) => l.customer_id === p_customer_id)) return 0;
        return pay(tables, p_customer_id, "google_review_linked", "google", setting(tables, "points_google_review", 50), null)?.points ?? 0;
      },
    },
  };
}

function reviewChecked(tables, reviewId) {
  const r = (tables.product_reviews ?? []).find((x) => x.id === reviewId);
  const slug = (tables.products ?? []).find((p) => p.id === r?.product_id)?.slug;
  if (!r || r.status !== "approved" || !r.customer_id || !r.order_id || !["mpillow-premium", "mpillow-basic", "mbolster"].includes(slug)) return 0;
  return pay(tables, r.customer_id, "review_checked", r.product_id, setting(tables, "points_review", 100), `Review of ${slug}`)?.points ?? 0;
}

function setting(tables, key, fallback) {
  const v = (tables.site_settings ?? []).find((r) => r.key === key)?.value?.trim();
  return v && /^\d{1,6}$/.test(v) ? Number(v) : fallback;
}

function pay(tables, customerId, kind, activityKey, points, note) {
  const ledger = (tables.points_ledger ??= []);
  const on = (tables.site_settings ?? []).find((r) => r.key === "points_enabled")?.value === "true";
  if (!on || points <= 0 || ledger.some((r) => r.customer_id === customerId && r.kind === kind && r.activity_key === activityKey)) return null;
  const row = {
    id: `pts-activity-${ledger.length + 1}`,
    customer_id: customerId,
    kind,
    points,
    order_id: null,
    refund_id: null,
    note,
    created_by_profile_id: null,
    milestone: null,
    activity_key: activityKey,
    created_at: new Date().toISOString(),
  };
  ledger.push(row);
  return row;
}
