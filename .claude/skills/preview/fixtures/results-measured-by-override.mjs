// PRD-staff-work-on-results slice 04: Owners and Admins choose which Staff
// profile did the customisation on a submitted or paid Result. Ids carry an
// `8d04` segment so they meet no other fixture. All made up.
//
//  - Grace Ong's Mpillow Premium M was paid in store, measured by Wei Ling.
//    The Owner can move its Measured by to another Staff profile, never to
//    the customer; the floor lead (Results and Results: make changes, not
//    Owner or Admin) sees it locked as sent.
//    preview shoot /settings/results/00000000-0000-4000-8d04-000000000101 --click '#measured-by'
//    preview shoot --as floor@preview.local /settings/results/00000000-0000-4000-8d04-000000000101
//  - Aaron Lim measured himself and paid online: locked for the Owner too,
//    because switching to Staff would add the measurement fee.
//    preview shoot /settings/results/00000000-0000-4000-8d04-000000000102
//  - Mei Chen's Draft stalled on a Staff device and Staff finished it by hand
//    (Finish customisation…): held, never sent to the group, no Order. Slice
//    05: only the Owner or Admin can move its Measured by, between Staff
//    profiles; the floor lead sees it locked.
//    preview shoot /settings/results/00000000-0000-4000-8d04-000000000103 --click '#measured-by'
//    preview shoot --as floor@preview.local /settings/results/00000000-0000-4000-8d04-000000000103
//  - Nadia Rahman's Draft was finished by hand with nobody recorded as
//    measuring. The migrations make measured_by_type not null (default
//    by_user), so this row only shows what Send to Telegram's "Who measured?"
//    does if one ever has none: it offers only by user, and says why.
//    preview shoot "/settings/results?tab=dropped&q=Nadia" --click "Result actions" --click "Send to Telegram"

export const FLOOR = { id: "00000000-0000-4000-8d04-0000000000f1", email: "floor@preview.local" };

const id = (n) => `00000000-0000-4000-8d04-${String(n).padStart(12, "0")}`;
const WEI_LING = id(11);
const JESS = id(12);
const ARIF = id(13);
const IN_STORE = id(1);
const ONLINE = id(2);
const STUDIO = "00000000-0000-4000-8000-0000000a0006";

export default function resultsMeasuredByOverride({ now }) {
  const at = (hoursAgo) => new Date(now.getTime() - hoursAgo * 3_600_000).toISOString();
  const since = "2026-01-05T02:00:00Z";
  const profile = (profileId, name, member) => ({
    id: profileId,
    name,
    admin_user_id: member,
    archived_at: null,
    created_at: since,
    updated_at: since,
  });
  const order = (orderId, n, row) => ({
    id: orderId,
    order_number: `MP-${n}`,
    customer_id: null,
    currency: "SGD",
    subtotal: row.total,
    shipping_amount: 0,
    tax_amount: 0,
    discount_amount: 0,
    needs_attention: false,
    amount_refunded: 0,
    shipping_method_id: null,
    coupon_id: null,
    coupon_code: null,
    notes: null,
    internal_notes: null,
    tracking_number: null,
    locale: "en-US",
    ...row,
  });
  const answers = {
    gender: "female",
    ageGroup: "35-44",
    bedFirmness: "medium",
    acidReflux: "no",
    earDiscomfortSideSleep: "no",
    bloodPressureLevel: "normal",
    neckToBack: "9.5",
    headToBack: "19",
    neckLength: "8",
    sleepPositionType: ["side"],
    sleepPainAreas: ["neck"],
    usesBolster: "no",
    notes: "",
  };
  return {
    users: [{ ...FLOOR, user_metadata: { full_name: "Preview Floor Lead" } }],
    tables: {
      admin_roles: [
        {
          id: "role-floor-lead",
          key: "floor-lead",
          name: "Floor lead",
          description: "Results, and makes changes to them",
          is_system: false,
          grants_all: false,
          permissions: ["results", "results-edit"],
          created_at: since,
          updated_at: since,
        },
      ],
      admin_users: [
        { id: "member-floor", auth_user_id: FLOOR.id, email: FLOOR.email, role: "floor-lead", role_id: "role-floor-lead", is_active: true, created_at: since, updated_at: since },
      ],
      mp_staff: [profile(WEI_LING, "Wei Ling", "member-staff"), profile(JESS, "Jess Tan", "member-staff"), profile(ARIF, "Arif", "member-floor")],
      orders: [
        order(IN_STORE, "20261219-0401", {
          email: "grace.ong@example.com",
          shipping_address: {
            recipient: "Grace Ong",
            line1: "5 Fernbrook Road\n#03-01\nSingapore",
            line2: null,
            city: "Singapore",
            state: null,
            postal_code: "534999",
            country: "SG",
            collect_location: { id: STUDIO, name: "Mpillow Studio" },
          },
          status: "delivered",
          total: 396,
          payment_method: "in_person",
          hand_over_on_payment: true,
          paid_at: at(30),
          delivered_at: at(30),
          created_at: at(31),
          updated_at: at(30),
        }),
        order(ONLINE, "20261218-0402", {
          email: "aaron.lim@example.com",
          shipping_address: { recipient: "Aaron Lim", line1: "8 Sample Grove #02-04", city: "Singapore", postal_code: "119999", country: "SG" },
          status: "confirmed",
          total: 320,
          payment_method: "stripe",
          paid_at: at(50),
          created_at: at(50),
          updated_at: at(50),
        }),
      ],
      mp_config_responses: [
        {
          id: id(101),
          data: { ...answers, name: "Grace Ong", shoulderLength: "41" },
          is_final: true,
          status: "captured",
          source: "manual",
          product_type: "pillow",
          suggested_size: "M",
          suggested_tier: "premium",
          assigned_size: "M",
          assigned_tier: "premium",
          assigned_at: at(31),
          final_amount: 396,
          currency: "SGD",
          payment_intent_id: null,
          authorized_amount: null,
          order_id: IN_STORE,
          customer_email: "grace.ong@example.com",
          measured_by_type: "staff",
          measured_by_staff_id: WEI_LING,
          location_id: STUDIO,
          paired_build_id: null,
          created_at: at(32),
          updated_at: at(30),
        },
        {
          id: id(102),
          data: { ...answers, name: "Aaron Lim", gender: "male", shoulderLength: "44" },
          is_final: true,
          status: "captured",
          source: "online_purchase",
          product_type: "pillow",
          suggested_size: "L",
          suggested_tier: "basic",
          assigned_size: "L",
          assigned_tier: "basic",
          assigned_at: at(52),
          final_amount: 320,
          currency: "SGD",
          payment_intent_id: "pi_preview_8d04",
          authorized_amount: 320,
          order_id: ONLINE,
          customer_email: "aaron.lim@example.com",
          measured_by_type: "by_user",
          measured_by_staff_id: null,
          paired_build_id: null,
          created_at: at(54),
          updated_at: at(50),
        },
        {
          id: id(103),
          data: { ...answers, name: "Mei Chen", shoulderLength: "39" },
          is_final: false,
          status: "held",
          source: "manual",
          product_type: "pillow",
          suggested_size: "M",
          suggested_tier: "premium",
          assigned_size: "M",
          assigned_tier: "premium",
          assigned_at: null,
          final_amount: 436,
          currency: "SGD",
          payment_intent_id: null,
          authorized_amount: null,
          order_id: null,
          customer_id: null,
          customer_email: "mei.chen@example.com",
          measured_by_type: "staff",
          measured_by_staff_id: WEI_LING,
          location_id: STUDIO,
          paired_build_id: null,
          created_at: at(26),
          updated_at: at(3),
        },
        {
          id: id(104),
          data: { ...answers, name: "Nadia Rahman", shoulderLength: "40" },
          is_final: false,
          status: "held",
          source: "manual",
          product_type: "pillow",
          suggested_size: "M",
          suggested_tier: "basic",
          assigned_size: "M",
          assigned_tier: "basic",
          assigned_at: null,
          final_amount: 298,
          currency: "SGD",
          payment_intent_id: null,
          authorized_amount: null,
          order_id: null,
          customer_id: null,
          customer_email: "nadia.rahman@example.com",
          measured_by_type: null,
          measured_by_staff_id: null,
          location_id: STUDIO,
          paired_build_id: null,
          created_at: at(28),
          updated_at: at(4),
        },
      ],
    },
  };
}
