import { supabaseAdmin } from "@/lib/supabase/server";
import { countQueue, type QueueCounts, type StageableRow } from "@/lib/results/queue-counts";

const PAGE = 1000;
const ID_CHUNK = 200;

const RESULT_COLUMNS =
  "id, status, source, payment_intent_id, created_at, order_id, topup_paid_at, authorized_amount, archived_at, paired_build_id, assigned_at";

type OrderFacts = NonNullable<StageableRow["order"]>;

export type QueueCountsResult = { ok: true; counts: QueueCounts } | { ok: false; error: string };

// ponytail: reads every Result and its linked Orders on each call; past ~20k Results move this into a SQL view.
export async function loadQueueCounts(now: Date = new Date()): Promise<QueueCountsResult> {
  const admin = supabaseAdmin();

  const rows: StageableRow[] = [];
  let total = Infinity;
  while (rows.length < total) {
    const { data, error, count } = await admin
      .from("mp_config_responses")
      .select(RESULT_COLUMNS, { count: "exact" })
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(rows.length, rows.length + PAGE - 1);
    if (error) return { ok: false, error: error.message };
    if (typeof count === "number") total = count;
    const page = (data ?? []) as unknown as StageableRow[];
    if (page.length === 0) break;
    rows.push(...page);
  }
  if (Number.isFinite(total) && rows.length < total) {
    return { ok: false, error: `Read ${rows.length} of ${total} Results; the counts would be short.` };
  }

  const orderIds = [...new Set(rows.map((r) => r.order_id).filter(Boolean) as string[])];
  const orders = new Map<string, OrderFacts>();
  const links = new Map<string, { last_sent_at: string | null; expires_at: string | null }>();
  for (let i = 0; i < orderIds.length; i += ID_CHUNK) {
    const ids = orderIds.slice(i, i + ID_CHUNK);
    const [orderRes, linkRes] = await Promise.all([
      admin.from("orders").select("id, status, paid_at, delivered_at, needs_attention").in("id", ids),
      admin.from("order_payment_links").select("order_id, last_sent_at, expires_at").in("order_id", ids),
    ]);
    if (orderRes.error) return { ok: false, error: orderRes.error.message };
    if (linkRes.error) return { ok: false, error: linkRes.error.message };
    for (const l of linkRes.data ?? []) links.set(l.order_id as string, l);
    for (const o of orderRes.data ?? []) {
      orders.set(o.id as string, {
        status: o.status ?? null,
        paid_at: o.paid_at ?? null,
        delivered_at: o.delivered_at ?? null,
        needs_attention: o.needs_attention ?? null,
        payment_link_sent_at: null,
        payment_link_expires_at: null,
      });
    }
  }

  const withOrders = rows.map((r) => {
    const order = r.order_id ? orders.get(r.order_id) : undefined;
    const link = r.order_id ? links.get(r.order_id) : undefined;
    return {
      ...r,
      order: order
        ? { ...order, payment_link_sent_at: link?.last_sent_at ?? null, payment_link_expires_at: link?.expires_at ?? null }
        : null,
    };
  });

  return { ok: true, counts: countQueue(withOrders, now) };
}
