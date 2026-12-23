// A Warehouse template and a Filling Template with a Neck support (item 62)
// made of 6D+ S (item 60), so in-store Stock out of a Premium M asks which
// filling the Neck support is made of. Only in its own scenario:
//   preview shoot --scenario inventory-stock-out /settings/inventory --click <Premium M> ...

//
// And, in its own scenario, a base filling with 5 on hand and two altered
// fillings made from it, one with 2 of its own and one with none:
//   preview shoot --scenario altered-fillings /settings/inventory --click Fillings \
//     --click "fill:Stock out for 8D Fold Fillings (S)=3" --viewport-only

const eightD = (id, name, alteration_name) => ({
  id,
  category: "filling",
  name,
  size: "S",
  subtype: null,
  alteration_of_item_id: alteration_name ? 9067 : null,
  alteration_name,
  is_active: true,
});
const received = (id, item_id, quantity_signed) => ({ id, item_id, quantity_signed, reason: "receive", metadata: {}, created_at: "2026-12-01T02:00:00Z" });

const piece = (section, slot, item_id, made_of_item_id = null) => ({
  template_id: 212,
  section,
  sub_section: "middle",
  slot,
  item_id,
  made_of_item_id,
  qty: 1,
});

export default function inventoryStockOut({ scenario }) {
  if (scenario === "altered-fillings") {
    return {
      tables: {
        items: [eightD(9067, "8D", null), eightD(9073, "8D Fold", "Fold"), eightD(9110, "8D Home", "Home")],
        inventory_transactions: [received(990001, 9067, 5), received(990002, 9073, 2)],
      },
    };
  }
  if (scenario !== "inventory-stock-out") return {};
  return {
    tables: {
      bom_templates: [
        { id: 211, kind: "pillow", key: "M", name: "Premium linen M", role: "warehouse", pillow_kind: "premium", pillow_variant: "linen", is_active: true },
        { id: 212, kind: "pillow", key: "M", name: "Neck support, 6D+ mix", role: "filling", is_active: true },
      ],
      bom_template_keys: [{ template_id: 212, key: "M" }],
      bom_template_lines: [
        { template_id: 211, item_id: 3, quantity: 1 },
        { template_id: 211, item_id: 8, quantity: 1 },
      ],
      filling_template_placements: [
        piece("left", 1, 60),
        piece("center", 1, 62, 60),
        piece("center", 2, 60),
        piece("right", 1, 60),
      ],
    },
  };
}
