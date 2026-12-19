// A Paired build left at the card step whose Mbolster Staff saved (long,
// SGD 180) and have not sent with Request payment. The customer's own status
// page should still show what they chose and the amount to reserve, not the
// saved build. Ids carry an `8b13` segment so they meet no other fixture. All
// made up.
//    /results/00000000-0000-4000-8b13-000000000001?token=00000000-0000-4000-8b13-0000000000aa

const ANCHOR = "00000000-0000-4000-8b13-000000000001";
const COMPANION = "00000000-0000-4000-8b13-000000000002";
const TOKEN = "00000000-0000-4000-8b13-0000000000aa";

export default function resultsCardStepSavedMbolster({ now }) {
  const hours = (n) => new Date(now.getTime() - n * 3_600_000).toISOString();
  const shared = {
    is_final: true,
    status: "held",
    source: "online_purchase",
    payment_intent_id: null,
    order_id: null,
    customer_email: "wei.lim@example.com",
    access_token: TOKEN,
    measured_by_type: "by_user",
    currency: "SGD",
    paired_build_id: ANCHOR,
    created_at: hours(30),
  };
  return {
    tables: {
      mp_config_responses: [
        {
          ...shared,
          id: ANCHOR,
          data: { name: "Wei Lim", gender: "male", ageGroup: "35-44", sleepPositionType: ["side"], sleepPainAreas: [], usesBolster: "yes" },
          product_type: "pillow",
          suggested_size: "M",
          suggested_tier: "premium",
          authorized_amount: 337,
          updated_at: hours(30),
        },
        {
          ...shared,
          id: COMPANION,
          data: { height_cm: 178, sleep_position: "side" },
          product_type: "bolster",
          suggested_length: "medium",
          assigned_length: "long",
          final_amount: 180,
          authorized_amount: 163.5,
          updated_at: hours(1),
        },
      ],
    },
  };
}
