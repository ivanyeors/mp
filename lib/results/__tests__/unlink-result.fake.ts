type Row = Record<string, unknown>;

type Db = Record<string, Row[]>;

type Write = { id: string; was: { status: string | null; customer_email: string | null; updated_at: string | null }; set: Row };

const sum = (rows: Row[]) => rows.reduce((t, r) => t + Number(r.points), 0);

const refused = (status: string) => ({ data: { status }, error: null });

export function unlinkResultRpc(args: Record<string, unknown>, db: Db): { data: unknown; error: { message: string } | null } {
  const writes = args.p_results as Write[];
  const account = args.p_account as string;
  const orderId = (args.p_order_id as string | null) ?? null;
  const to = (args.p_to as string | null) ?? null;
  const ids = writes.map((w) => w.id);
  if (writes.some((w) => !w.set.data || typeof w.set.data !== "object")) {
    return { data: null, error: { message: "Each Result is put back with its answers" } };
  }

  let order: Row | undefined;
  let lineIds: unknown[] = [];
  if (orderId) {
    if (!to || to === account) return { data: null, error: { message: "An unlink moves an Order from one Customer to another" } };
    order = (db.orders ?? []).find((o) => o.id === orderId);
    if (!order || order.customer_id !== account) return refused("order_moved");
    const lines = (db.order_items ?? []).filter((i) => i.order_id === orderId);
    lineIds = lines.map((l) => l.id);
    const other = lines.some(
      (l) => (l.kind ?? "goods") !== "service" && !ids.includes(String((l.customization_snapshot as Row | null)?.result_id)),
    );
    if (other) return refused("other_lines");
    if ((db.rma_requests ?? []).some((r) => r.order_id === orderId)) return refused("returns");
    if ((db.readjustment_bookings ?? []).some((b) => b.fee_order_id === orderId || lineIds.includes(b.order_item_id))) {
      return refused("readjustments");
    }
    if ((db.product_reviews ?? []).some((r) => r.order_id === orderId)) return refused("reviews");
    if ((db.customer_review_requests ?? []).some((r) => r.order_id === orderId)) return refused("review_requests");
    const onOrder = (db.points_ledger ?? []).filter((e) => e.order_id === orderId);
    if (!order.paid_at && onOrder.some((e) => e.kind === "spend") && !onOrder.some((e) => e.kind === "spend_release")) {
      return refused("points_applied");
    }
  }

  const rows = writes.map((w) => (db.mp_config_responses ?? []).find((r) => r.id === w.id));
  for (const [k, row] of rows.entries()) {
    const was = writes[k]!.was;
    if (!row) return refused("changed");
    if (row.status === "accepted" && !row.order_id) return refused("accepting");
    if (
      row.customer_id !== account ||
      (row.order_id ?? null) !== orderId ||
      (row.status ?? null) !== (was.status ?? null) ||
      (row.customer_email ?? null) !== (was.customer_email ?? null) ||
      (row.updated_at ?? null) !== (was.updated_at ?? null)
    ) {
      return refused("changed");
    }
  }
  for (const [k, row] of rows.entries()) Object.assign(row!, writes[k]!.set);
  if (!order) return { data: { status: "unlinked", points_taken: 0, points_short: 0, entries: [] }, error: null };

  const ledger = (db.points_ledger ??= []);
  let available = Math.max(sum(ledger.filter((e) => e.customer_id === account)), 0);
  const candidates = (db.points_order_candidates ??= []);
  if (!ledger.some((e) => e.order_id === orderId && e.kind === "earn")) {
    const pending = sum(candidates.filter((c) => c.order_id === orderId && c.customer_id === account));
    if (pending > 0) {
      ledger.push({ id: `earn-${orderId}`, customer_id: account, kind: "earn", points: pending, order_id: orderId });
      available += pending;
    }
    db.points_order_candidates = candidates.filter((c) => c.order_id !== orderId);
  }
  const unlinkKey = (e: Row) => String(e.refund_id ?? "");
  const taken = new Set(ledger.filter((e) => unlinkKey(e).startsWith("unlink:")).map((e) => unlinkKey(e).slice("unlink:".length)));
  const refunded = sum(
    ledger.filter((e) => e.order_id === orderId && e.customer_id === account && e.kind === "clawback" && !unlinkKey(e).startsWith("unlink:")),
  );
  let total = 0;
  let short = 0;
  const entries: Row[] = [];
  const owedEntries = ledger.filter(
    (e) => e.order_id === orderId && e.customer_id === account && ["earn", "pillow_named"].includes(String(e.kind)) && !taken.has(String(e.id)),
  );
  for (const e of owedEntries.sort((a, b) => Number(b.kind === "earn") - Number(a.kind === "earn"))) {
    const owed = Math.max(Number(e.points) + (e.kind === "earn" ? refunded : 0), 0);
    const take = Math.min(owed, available);
    if (take > 0) {
      ledger.push({ id: `claw-${String(e.id)}`, customer_id: account, kind: "clawback", points: -take, order_id: orderId, refund_id: `unlink:${String(e.id)}` });
    }
    available -= take;
    total += take;
    short += owed - take;
    entries.push({ entry_id: e.id, kind: e.kind, owed, taken: take });
  }
  for (const a of db.order_item_sleepers ?? []) {
    if (lineIds.includes(a.order_item_id)) Object.assign(a, { sleeper_id: null, removed_at: a.removed_at ?? "now" });
  }
  Object.assign(order, { customer_id: to, email: String(args.p_email).trim().toLowerCase() });
  (db.order_timeline ??= []).push({ order_id: orderId, event_type: "customer_moved" });
  return {
    data: { status: "unlinked", order_number: order.order_number, paid: order.paid_at != null, points_taken: total, points_short: short, entries },
    error: null,
  };
}
