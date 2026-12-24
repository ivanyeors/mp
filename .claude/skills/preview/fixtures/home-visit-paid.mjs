// `--scenario home-visits-fee`: a home visit whose fee was paid online (ADR 0078),
// all made up. Jamie Lim booked a home visit, paid the S$240 Home visit fee on
// Stripe Checkout, and the held time became the booking.
//
//   Order        MP-20261224-0007  /settings/orders/00000000-0000-4000-8000-0000007a0001
//   After paying /appointments/home-visit/confirmed?session_id=cs_test_previewhomevisit0001
//
// The page after paying reads the visit from Google Calendar, which the preview
// has not. Load the stand-in with the paid visit in it:
//
//   PREVIEW_PAID_HOME_VISIT=1 NODE_OPTIONS="--max-old-space-size=4096 --import=$PWD/.claude/skills/preview/lib/sample-calendar.mjs" \
//     .claude/skills/preview/preview shoot --scenario home-visits-fee "/appointments/home-visit/confirmed?session_id=cs_test_previewhomevisit0001"
//
// Without it the page says the team will be in touch, as it does when a paid
// visit's time is no longer on the calendar.

export const PAID_HOME_VISIT_ORDER = "00000000-0000-4000-8000-0000007a0001";
export const PAID_HOME_VISIT_EVENT = "ev-preview-paid-home-visit";
const JAMIE = "00000000-0000-4000-8000-0000007a0c01";
const SGT = 8 * 3_600_000;

export default function homeVisitPaid({ scenario, now }) {
  if (scenario !== "home-visits-fee") return { tables: {} };
  const at = (minutes) => new Date(now.getTime() - minutes * 60_000).toISOString();
  const local = new Date(now.getTime() + SGT);
  const visit = (hour) =>
    new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + 6, hour) - SGT).toISOString();
  const when = new Intl.DateTimeFormat("en-SG", {
    timeZone: "Asia/Singapore",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(visit(14)));

  return {
    tables: {
      customers: [
        {
          id: JAMIE,
          auth_user_id: null,
          email: "jamie.lim@example.com",
          first_name: "Jamie",
          last_name: "Lim",
          phone: "+6591230042",
          locale: "en-US",
          created_at: at(20),
          updated_at: at(20),
        },
      ],
      orders: [
        {
          id: PAID_HOME_VISIT_ORDER,
          order_number: "MP-20261224-0007",
          customer_id: JAMIE,
          email: "jamie.lim@example.com",
          phone: "+6591230042",
          status: "confirmed",
          currency: "SGD",
          subtotal: 240,
          shipping_amount: 0,
          tax_amount: 0,
          discount_amount: 0,
          points_spent: 0,
          points_discount: 0,
          coupon_id: null,
          coupon_code: null,
          total: 240,
          shipping_address: {
            recipient: "Jamie Lim",
            line1: "Home visit",
            line2: null,
            city: "Singapore",
            state: null,
            postal_code: "",
            country: "SG",
          },
          shipping_method_id: null,
          payment_method: "stripe",
          payment_reference: "pi_preview_home_visit",
          paid_at: at(17),
          stripe_session_id: "cs_test_previewhomevisit0001",
          locale: "en-US",
          needs_attention: false,
          amount_refunded: 0,
          notes: null,
          internal_notes: null,
          created_at: at(20),
          updated_at: at(17),
        },
      ],
      order_items: [
        {
          id: "00000000-0000-4000-8000-0000007a1001",
          order_id: PAID_HOME_VISIT_ORDER,
          variant_id: null,
          kind: "service",
          service_key: "home_visit",
          sku: "SERVICE-HOME-VISIT",
          product_title: "Home visit fee",
          variant_title: `Visit on ${when}`,
          quantity: 1,
          unit_price: 240,
          total_price: 240,
          unit_cost: 0,
          total_cost: 0,
          image_url: null,
          created_at: at(20),
        },
      ],
      order_payments: [
        {
          id: "pay_preview_home_visit",
          order_id: PAID_HOME_VISIT_ORDER,
          type: "charge",
          amount: 240,
          currency: "SGD",
          stripe_object_id: "pi_preview_home_visit",
          metadata: {},
          occurred_at: at(17),
          created_at: at(17),
        },
      ],
      order_timeline: [
        {
          id: "00000000-0000-4000-8000-0000007a2001",
          order_id: PAID_HOME_VISIT_ORDER,
          event_type: "home_visit_hold",
          message: `Home visit fee for the visit on ${when}. Awaiting payment. The time is held until 2:36 pm.`,
          metadata: {
            source: "home_visit",
            calendar_event_id: PAID_HOME_VISIT_EVENT,
            starts_at: visit(14),
            ends_at: visit(17),
            party_size: 1,
          },
          created_at: at(20),
        },
        {
          id: "00000000-0000-4000-8000-0000007a2002",
          order_id: PAID_HOME_VISIT_ORDER,
          event_type: "paid",
          message: "Payment received via Stripe",
          metadata: {},
          created_at: at(17),
        },
        {
          id: "00000000-0000-4000-8000-0000007a2003",
          order_id: PAID_HOME_VISIT_ORDER,
          event_type: "home_visit_booked",
          message: `Home visit confirmed for ${when}.`,
          metadata: { source: "home_visit", calendar_event_id: PAID_HOME_VISIT_EVENT, starts_at: visit(14) },
          created_at: at(17),
        },
      ],
    },
  };
}
