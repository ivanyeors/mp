import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { requireAdminPage } from "@/lib/auth/admin";
import { listQueuePage } from "@/lib/results/admin/queue-page";
import { loadQueueCounts } from "@/lib/results/admin/queue-counts";
import { hasPermission } from "@/lib/auth/permissions";
import { listStaffProfiles, withoutLoginEmails } from "@/lib/staff/admin";
import ResultsPage, { type ResultsInitialData } from "./results-client";

export const runtime = "nodejs";

export default async function ResultsRoute({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;

  const ctx = await requireAdminPage("results", locale);

  const staffLoad = listStaffProfiles({ includeArchived: true }).catch(() => null);
  const counts = await loadQueueCounts();
  const [responses, staff] = await Promise.all([listQueuePage(counts.ok ? counts.counts : null), staffLoad]);

  const initialData: ResultsInitialData = {
    responses:
      responses.status === 200
        ? (responses.body as unknown as ResultsInitialData["responses"])
        : null,
    counts: counts.ok ? counts.counts : null,
    countsError: counts.ok ? null : counts.error,
    staff: staff ? { ok: true, rows: hasPermission(ctx, "users") ? staff : withoutLoginEmails(staff) } : null,
  };

  return (
    <ResultsPage
      initialData={initialData}
      canOpenCustomers={hasPermission(ctx, "customers")}
      canLinkCustomers={hasPermission(ctx, "customers-edit")}
      canNamePillows={hasPermission(ctx, "customer-fittings")}
      canMarkPaid={hasPermission(ctx, "orders")}
    />
  );
}
