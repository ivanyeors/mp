// PRD-results-vs-orders slice 04: rows whose status line the other Results
// fixtures do not show. Ids carry an `e4` segment so they meet no other
// fixture. All made up.
//
// Submitted Results are is_final (submitResult writes it), so their Send to
// Telegram reads "Sent to group".
// To do:    a held build (Nora Chua), already sent.
// Dropped:  a measurement Staff took in store and never sent, with nobody
//           chosen as Measured by (Ivy Tan, the newest row), so Send to
//           Telegram in its row menu asks "Who measured?". This is the real
//           path: a Staff-device draft whose Staff member has no acting
//           profile gets no measured_by.
// Waiting:  an Assist link build with one reminder sent and the next in 2 days
//           (Farah Aziz); a hold ending within the day after its last-day
//           reminder (Daniel Ong); an assigned build with no email, so no
//           reminder can go (Grace Yeo).

const id = (n) => `00000000-0000-4000-80e4-${String(n).padStart(12, "0")}`;

export default function resultsRow({ now }) {
  const at = (hoursAgo) => new Date(now.getTime() - hoursAgo * 3_600_000).toISOString();
  const result = (n, name, row) => ({
    id: id(100 + n),
    data: { name, gender: "male", ageGroup: "45-54", shoulderLength: "46" },
    is_final: true,
    source: "online_purchase",
    product_type: "pillow",
    suggested_size: "L",
    suggested_tier: "basic",
    paired_build_id: null,
    payment_intent_id: "pi_preview_e4",
    authorized_amount: 280,
    currency: "SGD",
    measured_by_type: "by_user",
    customer_email: `${name.toLowerCase().replace(/ /g, ".")}@example.com`,
    created_at: at(30),
    updated_at: at(20),
    ...row,
  });

  return {
    tables: {
      mp_config_responses: [
        result(1, "Nora Chua", { status: "held", created_at: at(26), updated_at: at(26) }),
        result(5, "Ivy Tan", {
          status: null,
          source: null,
          is_final: false,
          measured_by_type: null,
          payment_intent_id: null,
          authorized_amount: null,
          suggested_size: null,
          suggested_tier: null,
          customer_email: null,
          location_id: "00000000-0000-4000-8000-0000000a0006",
          created_at: at(0.5),
          updated_at: at(0.2),
        }),
        result(2, "Farah Aziz", {
          status: "assigned",
          source: "staff_assisted",
          payment_intent_id: null,
          authorized_amount: null,
          assigned_size: "L",
          assigned_tier: "basic",
          created_at: at(24 * 5),
          assigned_at: at(24 * 4),
          payment_reminder_count: 1,
          payment_reminder_last_at: at(24),
          updated_at: at(24),
        }),
        result(3, "Daniel Ong", {
          status: "assigned",
          assigned_size: "L",
          assigned_tier: "basic",
          created_at: at(24 * 6 + 7),
          assigned_at: at(24 * 5),
          payment_reminder_count: 1,
          payment_reminder_last_at: at(24 * 2),
          last_day_reminder_at: at(5),
          updated_at: at(5),
        }),
        result(4, "Grace Yeo", {
          status: "assigned",
          customer_email: null,
          assigned_size: "M",
          assigned_tier: "premium",
          created_at: at(24 * 3),
          assigned_at: at(24 * 2),
          updated_at: at(24 * 2),
        }),
      ],
    },
  };
}
