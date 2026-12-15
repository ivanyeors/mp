// Pillow for on the configurator's first question (ADR 0065,
// .claude/PRD-sleepers/issues/06-configurator-picker.md). Priya Nair signs in
// as a Customer, has bought no pillow, and has two names on her account: Mum,
// whom Staff tied to an in-store fitting, and Kai, with nothing yet. She is
// asked who the pillow is for, with For me, For Mum, For Kai and For someone
// else; picking Mum offers Mum's fitting answers.
//
//   preview shoot --as priya.nair@example.com /mp-config
//   preview shoot --as priya.nair@example.com /mp-config --click "Start" --click "For Mum"
//
// Every name, email and answer is invented.

const PRIYA_USER = "00000000-0000-4000-8000-000000000b61";
const PRIYA = "00000000-0000-4000-8000-0000000b6100";
const MUM = "00000000-0000-4000-8000-0000000b6101";
const KAI = "00000000-0000-4000-8000-0000000b6102";

export default function sleepersConfigurator({ now }) {
  const ago = (days) => new Date(now.getTime() - days * 86_400_000).toISOString();
  return {
    users: [{ id: PRIYA_USER, email: "priya.nair@example.com", user_metadata: { full_name: "Priya Nair" } }],
    tables: {
      customers: [
        {
          id: PRIYA,
          auth_user_id: PRIYA_USER,
          email: "priya.nair@example.com",
          first_name: "Priya",
          last_name: "Nair",
          phone: null,
          locale: "en-US",
          tags: [],
          marketing_email: "not_subscribed",
          total_orders: 0,
          total_spent: 0,
          created_at: ago(40),
          updated_at: ago(2),
        },
      ],
      customer_sleepers: [
        { id: MUM, customer_id: PRIYA, name: "Mum", created_by: "staff", created_at: ago(30) },
        { id: KAI, customer_id: PRIYA, name: "Kai", created_by: "customer", created_at: ago(10) },
      ],
      customer_fittings: [
        {
          id: "00000000-0000-4000-8000-0000000b61f1", customer_id: PRIYA, sleeper_id: MUM, batch_id: null, source: "google_form",
          source_key: "b6".repeat(32), created_customer: false, matched_by: "phone", fitted_at: ago(200), imported_at: ago(30),
          name_on_form: "Lakshmi Nair", email_on_form: null, mobile_on_form: "9123 0611",
          shoulder_length_in: 16.5, neck_to_back_in: 2.25, head_to_back_in: 0.75, neck_length_in: 3,
          recommended_size: "M", configuration_type: "T8", profile_side: "M-SN", sleeper_type: "Back sleeper",
          sleep_symptoms: ["Neck pain"], blood_pressure: "Normal", acid_reflux: true, ear_discomfort_side_sleep: false,
          bed_firmness: "Medium", uses_bolster: true, age_group: "60+", gender: "Female", discovery_source: null,
          referred_by: null, serviced_by: "Sophie", serviced_by_staff_id: null, notes: null, drive_files: [], other_answers: {},
        },
      ],
    },
  };
}
