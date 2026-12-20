// PRD-dropped-result-paid-in-store slice 05: Finish customisation… on a Draft
// Result that stopped on a Staff device. Ids carry an `8b15` segment so they
// meet no other fixture. All made up.
//
//  - Aisha Rahman's Draft stopped at Shoulder with no measurements typed:
//    Staff measured her by hand and she paid at the counter. Results reads
//    Not sized yet and —; its row menu offers Finish customisation…
//    /settings/results/00000000-0000-4000-8b15-000000000101
//  - Farid Tan's Draft was finished already (held, a saved build and price,
//    no assigned_at): it reads Saved, not bought with its amount, and offers
//    Record in-store payment…
//    /settings/results/00000000-0000-4000-8b15-000000000102

const id = (n) => `00000000-0000-4000-8b15-${String(n).padStart(12, "0")}`;
const STUDIO = "00000000-0000-4000-8000-0000000a0006";

export default function resultsFinishDraft({ now }) {
  const days = (n) => new Date(now.getTime() - n * 86_400_000).toISOString();
  const answers = { gender: "female", ageGroup: "25-34", sleepPositionType: ["side"], sleepPainAreas: [], usesBolster: "no" };
  return {
    tables: {
      mp_config_responses: [
        {
          id: id(101),
          data: { ...answers, name: "Aisha Rahman" },
          is_final: false,
          status: null,
          source: "manual",
          product_type: "pillow",
          currency: "SGD",
          payment_intent_id: null,
          authorized_amount: null,
          order_id: null,
          customer_id: null,
          customer_email: null,
          measured_by_type: "staff",
          location_id: STUDIO,
          created_at: days(1),
          updated_at: days(1),
        },
        {
          id: id(102),
          data: { ...answers, name: "Farid Tan", gender: "male" },
          is_final: false,
          status: "held",
          source: "manual",
          product_type: "pillow",
          assigned_size: "L",
          assigned_tier: "premium",
          final_amount: 486,
          currency: "SGD",
          payment_intent_id: null,
          authorized_amount: null,
          order_id: null,
          customer_id: null,
          customer_email: "farid.tan@example.com",
          measured_by_type: "staff",
          location_id: STUDIO,
          created_at: days(2),
          updated_at: days(0),
        },
      ],
    },
  };
}
