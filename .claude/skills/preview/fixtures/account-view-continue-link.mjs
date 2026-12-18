// PRD-customer-account-view, the Continue link after a Staff link (owner,
// 2026-12-18, "Option A"). Staff linked Lily Ong's Dropped Draft to her
// daughter Grace Ong's account, for Grace's Sleeper Mum, so the Draft now
// carries Grace's email and the link's `linkedEmail` marker. Lily opens her own
// Continue link or status page: the email box starts empty and the status page
// names no email, so Grace's email is never shown to her. Hannah Koh's Draft
// was never linked, and her Continue link still fills in her own email.
//
//   preview shoot --signed-out "/mp-config?draft=00000000-0000-4000-80c1-000000000001&token=00000000-0000-4000-80c1-0000000000a1"
//   preview shoot --signed-out "/results/00000000-0000-4000-80c1-000000000001?token=00000000-0000-4000-80c1-0000000000a1"
//   preview shoot --signed-out "/mp-config?draft=00000000-0000-4000-80c1-000000000002&token=00000000-0000-4000-80c1-0000000000a2"
//
// Ids carry a `c1` segment so they meet no other fixture. Every name, email
// and answer is invented.

const id = (n) => `00000000-0000-4000-80c1-${String(n).padStart(12, "0")}`;
const GRACE = id(100);
const MUM = id(101);
const LILY_DRAFT = id(1);

export default function accountViewContinueLink({ now }) {
  const ago = (days) => new Date(now.getTime() - days * 86_400_000).toISOString();
  const answers = {
    gender: "female",
    ageGroup: "65-plus",
    bloodPressureLevel: "normal",
    earDiscomfortSideSleep: "no",
    bedFirmness: "medium-soft",
    acidReflux: "no",
    sleepPainAreas: ["neck"],
    sleepPositionType: ["side-and-back"],
    usesBolster: "no",
    shoulderLength: "43.18",
    neckToBack: "10.16",
    headToBack: "20.32",
    neckLength: "8.89",
    notes: "",
    configurator: "full",
  };
  const draft = (n, row) => ({
    id: id(n),
    is_final: false,
    status: null,
    source: "online_customization",
    product_type: "pillow",
    paired_build_id: null,
    payment_intent_id: null,
    authorized_amount: null,
    order_id: null,
    measured_by_type: "by_user",
    customer_phone: null,
    access_token: `00000000-0000-4000-80c1-0000000000a${n}`,
    created_at: ago(9),
    updated_at: ago(1),
    ...row,
  });

  return {
    tables: {
      customers: [
        {
          id: GRACE,
          email: "grace.ong@example.com",
          first_name: "Grace",
          last_name: "Ong",
          phone: "+6591230101",
          locale: "en-US",
          tags: [],
          marketing_email: "not_subscribed",
          total_orders: 0,
          total_spent: 0,
          created_at: ago(30),
          updated_at: ago(1),
        },
      ],
      customer_sleepers: [{ id: MUM, customer_id: GRACE, name: "Mum", created_by: "customer", created_at: ago(20) }],
      mp_config_responses: [
        draft(1, {
          customer_id: GRACE,
          customer_email: "grace.ong@example.com",
          data: {
            ...answers,
            name: "Lily Ong",
            pillowFor: "other",
            sleeperId: MUM,
            pillowForBy: "staff",
            linkedEmail: "grace.ong@example.com",
          },
        }),
        draft(2, {
          customer_id: null,
          customer_email: "hannah.koh@example.com",
          data: { ...answers, name: "Hannah Koh", ageGroup: "35-44" },
        }),
      ],
      admin_audit_log: [
        {
          id: id(201),
          actor_id: null,
          actor_email: "staff@preview.local",
          action: "result.customer_link",
          entity_type: "result",
          entity_id: LILY_DRAFT,
          before: {
            customer_id: null,
            customer_email: "lily.ong@example.com",
            customer_phone: null,
            pillowFor: null,
            sleeperId: null,
            pillowForBy: null,
          },
          after: {
            customer_id: GRACE,
            customer_email: "grace.ong@example.com",
            pillowFor: "other",
            sleeperId: MUM,
            pillowForBy: "staff",
            created: false,
            marketing_box: true,
            pair: [LILY_DRAFT],
          },
          created_at: ago(1),
        },
      ],
    },
  };
}
