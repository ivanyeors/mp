import type { CostVisibility } from "@/lib/ecommerce/admin/products";
import { IN_PROGRESS, IN_PROGRESS_ORDER_STATUSES } from "@/lib/ecommerce/order-status-filter";
import { sumOrderItemQuantities } from "@/lib/ecommerce/orders";
import {
  applyOrdersPaidAtRange,
  parseOrdersPaidAtRange,
} from "@/lib/ecommerce/orders-paid-at-range";
import { supabaseAdmin } from "@/lib/supabase/server";
import { sanitizeSearchTerm } from "@/lib/supabase/like-pattern";
import {
  ORDER_RESULT_SPEC_COLUMNS,
  orderBuildSpec,
  type OrderResultSpec,
} from "@/lib/ecommerce/admin/order-build-spec";

export interface AdminOrdersListParams {
  status?: string | null;
  email?: string | null;
  customer_id?: string | null;
  search?: string | null;
  page?: string | null;
  limit?: string | null;
  sort?: string | null;
  date_from?: string | null;
  date_to?: string | null;
  custom?: string | null;
  attention?: string | null;
}

export interface AdminOrderRow extends Record<string, unknown> {
  id: string;
  items_count: number;
  build_spec: string | null;
  margin?: { gross_margin: number; margin_pct: number | null } | null;
}

export interface AdminOrdersListPayload {
  ok: true;
  rows: AdminOrderRow[];
  total: number;
  page: number;
  limit: number;
}

export type AdminOrdersListResult =
  | { status: 200; body: AdminOrdersListPayload }
  | { status: 400 | 500; body: { error: string } };

export async function listAdminOrders(
  params: AdminOrdersListParams,
  { canSeeCost }: CostVisibility,
): Promise<AdminOrdersListResult> {
  const status = params.status ?? null;
  const email = params.email ?? null;
  const customer_id = params.customer_id ?? null;
  const search = params.search ?? null;
  const page = parseInt(params.page ?? "1", 10);
  const limit = Math.min(parseInt(params.limit ?? "20", 10), 100);
  const sort = params.sort ?? "created_at.desc";
  const paidAtRange = parseOrdersPaidAtRange(
    params.date_from ?? null,
    params.date_to ?? null,
  );
  if (!paidAtRange.ok) {
    return { status: 400, body: { error: paidAtRange.error } };
  }

  const admin = supabaseAdmin();
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  let query =
    params.custom === "1"
      ? admin
          .from("orders")
          .select(`*, order_items(quantity), mp_config_responses!inner(${ORDER_RESULT_SPEC_COLUMNS})`, { count: "exact" })
      : admin
          .from("orders")
          .select(`*, order_items(quantity), mp_config_responses(${ORDER_RESULT_SPEC_COLUMNS})`, { count: "exact" });

  if (params.attention === "1" || params.attention === "paid") query = query.eq("needs_attention", true);
  if (params.attention === "paid") query = query.not("paid_at", "is", null);
  if (status === IN_PROGRESS) query = query.in("status", [...IN_PROGRESS_ORDER_STATUSES]);
  else if (status) query = query.eq("status", status);
  if (email) query = query.ilike("email", `%${email}%`);
  if (customer_id) query = query.eq("customer_id", customer_id);
  if (search) {
    const term = sanitizeSearchTerm(search);
    if (term) {
      query = query.or(`order_number.ilike.%${term}%,email.ilike.%${term}%`);
    }
  }
  query = applyOrdersPaidAtRange(query, paidAtRange.range);

  const [sortColumn, sortDir] = sort.split(".");
  const ascending = sortDir === "asc";
  query = query.order(sortColumn ?? "created_at", { ascending });

  query = query.range(from, to);

  const { data, error, count } = await query;
  if (error) return { status: 500, body: { error: error.message } };

  const orderIds = (data ?? []).map((row: { id: string }) => row.id);
  const marginByOrder = new Map<string, { gross_margin: number; margin_pct: number | null }>();
  if (canSeeCost && orderIds.length > 0) {
    const { data: margins, error: marginError } = await admin
      .from("order_margins")
      .select("order_id, gross_margin, margin_pct")
      .in("order_id", orderIds);
    if (marginError) return { status: 500, body: { error: marginError.message } };
    for (const m of margins ?? []) {
      marginByOrder.set(m.order_id, {
        gross_margin: m.gross_margin,
        margin_pct: m.margin_pct,
      });
    }
  }

  const rows = (data ?? []).map(
    (row: Record<string, unknown> & { order_items?: unknown; mp_config_responses?: unknown; id: string }) => {
      const items = Array.isArray(row.order_items) ? row.order_items : [];
      const linked = Array.isArray(row.mp_config_responses) ? (row.mp_config_responses as OrderResultSpec[]) : [];
      const rest = { ...row };
      delete (rest as { order_items?: unknown }).order_items;
      delete (rest as { mp_config_responses?: unknown }).mp_config_responses;
      return {
        ...rest,
        items_count: sumOrderItemQuantities(items),
        build_spec: orderBuildSpec(linked),
        ...(canSeeCost ? { margin: marginByOrder.get(row.id) ?? null } : {}),
      };
    },
  ) as AdminOrderRow[];

  return {
    status: 200,
    body: { ok: true, rows, total: count ?? 0, page, limit },
  };
}
