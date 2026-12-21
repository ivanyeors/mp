import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { requireAdminPage } from "@/lib/auth/admin";
import { hasPermission } from "@/lib/auth/permissions";
import { loadOrdersDashboard } from "@/lib/ecommerce/admin/orders-dashboard";
import { listAdminOrders } from "@/lib/ecommerce/admin/orders-list";
import { parseOrderStatusFilter } from "@/lib/ecommerce/order-status-filter";
import SettingsOrdersPage, {
  ATTENTION_PARAM,
  type OrdersFilters,
  type OrdersInitialData,
} from "./orders-client";

export const runtime = "nodejs";

export default async function OrdersPage({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string }>;
  searchParams: Promise<{ attention?: string; custom?: string; status?: string }>;
}) {
  const { lang } = await params;
  const query = await searchParams;
  const initialFilters: OrdersFilters = {
    attention: query.attention === "paid" ? "paid" : query.attention === "1" ? "all" : "off",
    custom: query.custom === "1",
    status: parseOrderStatusFilter(query.status),
  };
  const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;

  const ctx = await requireAdminPage("orders", locale);
  const canSeeCost = hasPermission(ctx, "costings");

  const [dashboard, list] = await Promise.all([
    loadOrdersDashboard({}, { canSeeCost }),
    listAdminOrders(
      {
        page: "1",
        limit: "20",
        attention: ATTENTION_PARAM[initialFilters.attention],
        custom: initialFilters.custom ? "1" : null,
        status: initialFilters.status === "all" ? null : initialFilters.status,
      },
      { canSeeCost },
    ),
  ]);

  const initialData: OrdersInitialData = {
    dashboard: dashboard.status === 200 ? dashboard.body : null,
    list: list.status === 200 ? (list.body as unknown as OrdersInitialData["list"]) : null,
  };

  return (
    <SettingsOrdersPage
      key={`${initialFilters.attention}|${initialFilters.custom}|${initialFilters.status}`}
      initialFilters={initialFilters}
      initialData={initialData}
      canSeeCost={canSeeCost}
      canCreateOrder={hasPermission(ctx, "orders-edit") && hasPermission(ctx, "customers")}
      canCreateCustomer={hasPermission(ctx, "customers-edit")}
    />
  );
}
