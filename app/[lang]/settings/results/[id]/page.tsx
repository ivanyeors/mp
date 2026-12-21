import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { requireAdminPage } from "@/lib/auth/admin";
import { hasPermission } from "@/lib/auth/permissions";
import { customerIdForResult } from "@/lib/crm/customer-link";
import { supabaseAdmin } from "@/lib/supabase/server";
import {
  canEditFillingMix,
  loadFillingItems,
  loadResultAssignPrep,
} from "@/lib/results/admin/detail-prep";
import { loadResultFillingMix } from "@/lib/results/admin/filling-mix";
import { loadMpConfigResponseDetail } from "@/lib/results/admin/response-detail";
import { loadResultCustomerSummary } from "@/lib/results/admin/result-customer";
import { staffLinkedIds } from "@/lib/results/customer-unlink";
import { loadResultSizingPhotos } from "@/lib/results/admin/sizing-photos";
import { listStaffProfiles, withoutLoginEmails } from "@/lib/staff/admin";
import ResultDetailPage, { type ResultDetailInitialData } from "./result-detail-client";

export const runtime = "nodejs";

export default async function ResultDetailRoute({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string; id: string }>;
  searchParams?: Promise<{ finish?: string | string[] }>;
}) {
  const { lang, id } = await params;
  const finish = (await searchParams)?.finish;
  const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;

  const ctx = await requireAdminPage("results", locale);

  const detail = await loadMpConfigResponseDetail(id);
  const response = detail.status === 200 ? detail.body.response : null;

  const customerIdPromise =
    response && hasPermission(ctx, "customers")
      ? customerIdForResult(supabaseAdmin(), {
          customer_id: typeof response.customer_id === "string" ? response.customer_id : null,
          customer_email: typeof response.customer_email === "string" ? response.customer_email : null,
        }).catch(() => null)
      : Promise.resolve(null);

  const fillingMixPromise = response
    ? loadResultFillingMix(
        supabaseAdmin(),
        String(response.id),
        response.product_type === "bolster" ? "bolster" : "pillow",
      )
        .then((r) => (r.ok ? r.mix : null))
        .catch(() => null)
    : Promise.resolve(null);

  const customerPromise = customerIdPromise.then((cid) =>
    cid ? loadResultCustomerSummary(supabaseAdmin(), cid).catch(() => null) : null,
  );

  const sizingPhotosPromise =
    response && response.product_type !== "bolster"
      ? loadResultSizingPhotos(supabaseAdmin(), String(response.id)).catch((e: unknown) => {
          console.error(`[sizing-photo] ${id} photos not listed on the Result page:`, e instanceof Error ? e.message : e);
          return null;
        })
      : Promise.resolve([]);

  const staffPromise = listStaffProfiles({ includeArchived: true }).catch(() => null);

  const staffLinkedPromise =
    response && response.customer_id && hasPermission(ctx, "customers-edit") && hasPermission(ctx, "results-edit")
      ? staffLinkedIds(supabaseAdmin(), [String(response.id)])
          .then((ids) => ids.has(String(response.id)))
          .catch(() => false)
      : Promise.resolve(false);

  const [[assignPrep, fillingItems], customerId, fillingMix, customer, sizingPhotos, staff, customerLinkedByStaff] = await Promise.all([
    response && canEditFillingMix(response)
      ? Promise.all([
          loadResultAssignPrep(
            response,
            detail.status === 200 ? (detail.body.suggestion?.recommended ?? null) : null,
          ),
          loadFillingItems(),
        ])
      : Promise.resolve([null, null] as const),
    customerIdPromise,
    fillingMixPromise,
    customerPromise,
    sizingPhotosPromise,
    staffPromise,
    staffLinkedPromise,
  ]);

  const initialData: ResultDetailInitialData = {
    detail:
      detail.status === 200
        ? (detail.body as unknown as ResultDetailInitialData["detail"])
        : null,
    assignPrep: assignPrep as ResultDetailInitialData["assignPrep"],
    fillingItems,
    fillingMix,
    customerId,
    customer,
    sizingPhotos,
    canEdit: hasPermission(ctx, "results-edit"),
    canViewCustomers: hasPermission(ctx, "customers"),
    canEditCustomer: hasPermission(ctx, "customers-edit") && hasPermission(ctx, "results-edit"),
    customerLinkedByStaff,
    finishRequested: finish === "1",
    staff: staff ? (hasPermission(ctx, "users") ? staff : withoutLoginEmails(staff)) : null,
    ownerOrAdmin: ctx.grantsAll,
  };

  return <ResultDetailPage initialData={initialData} />;
}
