// PRD-permissions-view-edit slice 10: the Audit log keeps cost price from a
// role without Costings. Two changes that carry cost: Add from Inventory's
// checked prices (cost_cents) and a Costings service fee edit (costPrice).
// The Owner sees every cost; `preview shoot --as clerk@preview.local
// /settings/audit-log` shows the same rows with MSRP only. Ids carry an `a10c`
// segment so they meet no other fixture. All made up.

import { OWNER } from "./base.mjs";

const id = (n) => `00000000-0000-4000-a10c-${String(n).padStart(12, "0")}`;

export default function auditLogCost({ now }) {
  const at = (hoursAgo) => new Date(now.getTime() - hoursAgo * 3_600_000).toISOString();
  const fee = (msrp, costPrice) => ({ msrp, costPrice, currency: "SGD" });
  return {
    tables: {
      admin_audit_log: [
        {
          id: id(1),
          actor_id: OWNER.id,
          actor_email: OWNER.email,
          action: "product.push_from_inventory",
          entity_type: "product",
          entity_id: id(101),
          before: null,
          after: {
            item_ids: [31, 32],
            prices: [
              { item_id: 31, cost_cents: 1250, msrp_cents: 3900 },
              { item_id: 32, cost_cents: 1480, msrp_cents: 4500 },
            ],
            added: 2,
          },
          created_at: at(0.05),
        },
        {
          id: id(2),
          actor_id: OWNER.id,
          actor_email: OWNER.email,
          action: "costings.service_fees_update",
          entity_type: "service_prices",
          entity_id: null,
          before: {
            services: { measurement_premium: fee(80, 17.25), measurement_basic: fee(40, 9.5), readjustment: fee(30, 6) },
            readjustmentPolicy: { freeVisits: 1, freeWindowDays: 60 },
          },
          after: {
            services: { measurement_premium: fee(85, 18.75), measurement_basic: fee(40, 9.5), readjustment: fee(30, 6) },
            readjustmentPolicy: { freeVisits: 1, freeWindowDays: 60 },
          },
          created_at: at(0.1),
        },
      ],
    },
  };
}
