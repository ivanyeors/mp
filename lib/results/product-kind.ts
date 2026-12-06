export const ORDER_SYNCED_MBOLSTER_SOURCE = "online_bolster_customization";

export function isMbolsterResult(row: { product_type?: string | null; source?: string | null }): boolean {
  return row.product_type === "bolster" || row.source === ORDER_SYNCED_MBOLSTER_SOURCE;
}
