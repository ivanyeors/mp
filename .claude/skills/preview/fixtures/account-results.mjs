// The account holder's Results, by person (PRD-customer-account-view slice 05),
// as Ben Ong (crm.mjs), a Customer who is not Staff, sees them:
//
//   preview shoot --as ben.ong@example.com /account/results
//
//  - his own Mpillow, ready for his decision, with both sizing photos;
//  - Siew Lan's Dropped Draft, which Staff linked to his account as hers
//    (Who is this for?), listed under her name with her photos;
//  - Kai's Mbolster, held, found by Ben's email;
//  - an Mpillow for someone else he gave no name, under its own heading;
//  - a Result Staff unlinked from Ben's account again: back on its own email, so
//    nothing of it shows on his page, though its answers still name Siew Lan.
// results.mjs's Draft of Siew Lan Ong, on Ben's account with no answer, is his.
//
// Made-up names, answers and orders; the photos are results.mjs's samples.

import { SAMPLE_BACK_PHOTO, SAMPLE_SIDE_PHOTO } from "./results.mjs";

const BEN = "00000000-0000-4000-8000-0000000c0002";
const BEN_EMAIL = "ben.ong@example.com";
const SIEW_LAN = "00000000-0000-4000-8000-0000005e0b01";
const KAI = "00000000-0000-4000-8000-0000005e0b02";
const OWN = "00000000-0000-4000-b500-000000000001";
const SIEW_LANS = "00000000-0000-4000-b500-000000000002";
const KAIS = "00000000-0000-4000-b500-000000000003";
const UNLINKED = "00000000-0000-4000-b500-000000000004";
const UNNAMED = "00000000-0000-4000-b500-000000000005";

export default function accountResults({ now }) {
  const ago = (days) => new Date(now.getTime() - days * 86_400_000).toISOString();
  const result = (over) => ({
    is_final: true,
    product_type: "pillow",
    suggested_size: "M",
    suggested_tier: "premium",
    customer_id: BEN,
    customer_email: BEN_EMAIL,
    measured_by_type: "by_user",
    ...over,
  });
  const photos = (responseId, days) => [
    { view: "front", data_url: SAMPLE_BACK_PHOTO, screened_view: "back" },
    { view: "side", data_url: SAMPLE_SIDE_PHOTO, screened_view: "side" },
  ].map((p, n) => ({
    id: `${responseId.slice(0, -2)}${responseId.slice(-1)}${n}`,
    response_id: responseId,
    ...p,
    screening_status: "passed",
    taken_at: ago(days),
    uploaded_at: ago(days),
    created_at: ago(days),
    updated_at: ago(days),
  }));
  return {
    tables: {
      customer_sleepers: [
        { id: SIEW_LAN, customer_id: BEN, name: "Siew Lan", created_by: "staff", created_at: ago(9) },
        { id: KAI, customer_id: BEN, name: "Kai", created_by: "customer", created_at: ago(20) },
      ],
      mp_config_responses: [
        result({
          id: OWN,
          data: { name: "Ben Ong", pillowFor: "self" },
          status: "assigned",
          source: "online_purchase",
          assigned_size: "M",
          assigned_tier: "premium",
          created_at: ago(3),
          updated_at: ago(1),
        }),
        result({
          id: SIEW_LANS,
          data: { name: "Siew Lan Ong", pillowFor: "other", sleeperId: SIEW_LAN, pillowForBy: "staff" },
          is_final: false,
          status: null,
          source: "manual",
          suggested_size: "S",
          measured_by_type: "staff",
          measured_by_staff_id: "00000000-0000-4000-8000-0000000000a5",
          created_at: ago(9),
          updated_at: ago(2),
        }),
        result({
          id: KAIS,
          data: { name: "Kai Ong", pillowFor: "other", sleeperId: KAI },
          status: "held",
          source: "online_purchase",
          product_type: "bolster",
          suggested_size: null,
          suggested_tier: null,
          suggested_length: "short",
          customer_id: null,
          created_at: ago(5),
          updated_at: ago(5),
        }),
        result({
          id: UNNAMED,
          data: { name: "", pillowFor: "other" },
          status: "held",
          source: "online_purchase",
          suggested_size: "L",
          suggested_tier: "basic",
          created_at: ago(7),
          updated_at: ago(7),
        }),
        result({
          id: UNLINKED,
          data: { name: "Siew Lan Ong", pillowFor: "other", sleeperId: SIEW_LAN },
          is_final: false,
          status: null,
          source: "manual",
          customer_id: null,
          customer_email: "siewlan.ong@example.com",
          created_at: ago(12),
          updated_at: ago(4),
        }),
      ],
      mp_config_response_photos: [...photos(OWN, 3), ...photos(SIEW_LANS, 9), ...photos(UNLINKED, 12)],
    },
  };
}
