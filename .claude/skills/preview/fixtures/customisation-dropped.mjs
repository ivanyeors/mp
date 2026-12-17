// PRD-results-vs-orders slice 06: Dropped Results that belong to Customers in
// crm.mjs, for the Customers filter *Customisation: Dropped*. Ids carry an
// `e6` segment so they meet no other fixture. All made up.
//
// Kavya Iyer:  a Lead, subscribed; her Draft stopped 9 days ago, two Draft
//              reminders sent.
// Elena Goh:   a Lead, never asked; Staff measured her and pressed Save
//              without purchasing 12 days ago.
// Marcus Teo:  unsubscribed (bounced); declined 4 days ago. Listed by the
//              filter, reached by no campaign.
// Grace Lee:   bought 40 days ago, then dropped a Draft 2 days ago: listed.
// Chloe Tan:   dropped 60 days ago, then bought 40 days ago: not listed.
// Walk in:     a Staff device Draft with no email: Results says No email.
// *Dropped a customisation*: a Segment saved from the filter, for a
//              campaign's Audience picker.

const id = (n) => `00000000-0000-4000-80e6-${String(n).padStart(12, "0")}`;

export default function customisationDropped({ now }) {
  const ago = (days) => new Date(now.getTime() - days * 86_400_000).toISOString();
  const result = (n, name, days, row) => ({
    id: id(n),
    data: { name, configurator: "full", gender: "female", ageGroup: "35-44" },
    is_final: false,
    status: null,
    source: "online_customization",
    product_type: "pillow",
    paired_build_id: null,
    payment_intent_id: null,
    authorized_amount: null,
    order_id: null,
    measured_by_type: "by_user",
    customer_id: null,
    customer_email: `${name.toLowerCase().replace(/ /g, ".")}@example.com`,
    created_at: ago(days),
    updated_at: ago(days),
    ...row,
  });

  return {
    tables: {
      mp_config_responses: [
        result(1, "Kavya Iyer", 9, {}),
        result(2, "Elena Goh", 12, {
          status: "held",
          source: "manual",
          is_final: true,
          measured_by_type: "staff",
          measured_by_staff_id: "00000000-0000-4000-8000-0000000000a5",
          data: { name: "Elena Goh", gender: "female", ageGroup: "25-34" },
        }),
        result(3, "Marcus Teo", 4, {
          status: "declined",
          source: "online_purchase",
          is_final: true,
          payment_intent_id: "pi_preview_e6",
          authorized_amount: 320,
        }),
        result(4, "Grace Lee", 2, {}),
        result(5, "Chloe Tan", 60, {}),
        result(6, "Walk in", 3, { source: "manual", customer_email: null, data: { name: "Walk in" } }),
      ],
      customer_segments: [
        {
          id: id(201),
          name: "Dropped a customisation",
          filters: { dropped: "any" },
          filters_version: 2,
          created_at: ago(1),
          updated_at: ago(1),
          archived_at: null,
        },
      ],
      customer_emails: [
        { id: id(101), entity_id: id(1), template: "results.draft_reminder_1d", status: "sent", sent_at: ago(8) },
        { id: id(102), entity_id: id(1), template: "results.draft_reminder_1w", status: "sent", sent_at: ago(2) },
      ],
    },
  };
}
