import { NAME_PILLOW_REFUSED_STATUSES } from "@/lib/points/name-pillow";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

type Row = Record<string, unknown>;
type RpcResult = { data: unknown; error: { code: string; message: string } | null };

const NOT_PAID: readonly string[] = NAME_PILLOW_REFUSED_STATUSES;

const held = (item: Row) => Number(item.quantity ?? 0) - Number(item.returned_quantity ?? 0);

function setting(db: FakeDb, key: string): string | undefined {
  const v = db.site_settings?.find((r) => r.key === key)?.value;
  return typeof v === "string" ? v.trim() : undefined;
}

function grant(db: FakeDb, partners: ReadonlySet<string>, customerId: string, itemId: string, unit: number): number {
  const answer = db.order_item_sleepers?.find((a) => a.order_item_id === itemId && Number(a.unit) === unit);
  if (!answer || answer.points_ledger_id || answer.answered_by !== "customer" || answer.removed_at) return 0;
  const item = db.order_items?.find((i) => i.id === itemId);
  const order = item && db.orders?.find((o) => o.id === item.order_id);
  if (!item || !order || order.customer_id !== customerId || !order.paid_at) return 0;
  if (NOT_PAID.includes(String(order.status)) || order.self_purchase_partner_id || unit > held(item)) return 0;
  const line = db.customer_purchase_lines?.find((l) => l.order_item_id === itemId);
  if (!line || (line.product_type !== "pillow" && line.product_type !== "bolster")) return 0;
  const raw = setting(db, "points_name_pillow");
  const amount = raw !== undefined && /^\d{1,6}$/.test(raw) ? Number(raw) : 10;
  if (setting(db, "points_enabled")?.toLowerCase() !== "true" || amount <= 0 || partners.has(customerId)) return 0;
  const id = `pts-named-${itemId}-${unit}`;
  (db.points_ledger ??= []).push({
    id,
    customer_id: customerId,
    kind: "pillow_named",
    points: amount,
    order_id: order.id,
    note: `Order ${String(order.order_number)}${Number(item.quantity) > 1 ? `, unit ${unit}` : ""}`,
  });
  answer.points_ledger_id = id;
  return amount;
}

export function saveAnswerRpc(db: FakeDb, partners: ReadonlySet<string> = new Set()) {
  return async (fn: string, args: Record<string, unknown>): Promise<RpcResult> => {
    if (fn !== "save_customer_answer") return { data: null, error: { code: "PGRST202", message: `no stand-in for ${fn}` } };
    const customerId = String(args.p_customer_id);
    const itemId = String(args.p_order_item_id);
    const unit = Number(args.p_unit);
    const sleeperId = (args.p_sleeper_id as string | null) ?? null;
    const line = db.customer_purchase_lines?.find((l) => l.order_item_id === itemId && l.customer_id === customerId);
    const item = db.order_items?.find((i) => i.id === itemId);
    const sleeperOk = sleeperId === null || db.customer_sleepers?.some((s) => s.id === sleeperId && s.customer_id === customerId);
    if (!line || !item || (line.product_type !== "pillow" && line.product_type !== "bolster") || unit < 1 || unit > held(item) || !sleeperOk) {
      return { data: null, error: { code: "23514", message: "not a pillow or bolster this Customer holds" } };
    }
    const answers = (db.order_item_sleepers ??= []);
    const now = new Date().toISOString();
    const existing = answers.find((a) => a.order_item_id === itemId && Number(a.unit) === unit);
    if (existing) Object.assign(existing, { sleeper_id: sleeperId, answered_by: "customer", answered_at: now, removed_at: null });
    else answers.push({ order_item_id: itemId, unit, sleeper_id: sleeperId, answered_by: "customer", answered_at: now, removed_at: null });
    return { data: grant(db, partners, customerId, itemId, unit), error: null };
  };
}
