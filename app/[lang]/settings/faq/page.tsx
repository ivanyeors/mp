import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { requireAdminPage } from "@/lib/auth/admin";
import { hasPermission } from "@/lib/auth/permissions";
import { getAllFaqCategoriesAdmin, getAllFaqItemsAdmin } from "@/lib/faq";
import { listProductPickerOptions } from "@/lib/ecommerce/admin/product-picker";
import SettingsFaqPage from "./faq-client";

export const runtime = "nodejs";

export default async function FaqSettingsRoute({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
  const ctx = await requireAdminPage("faq", locale);

  const [categories, items, products] = await Promise.all([
    getAllFaqCategoriesAdmin(),
    getAllFaqItemsAdmin(),
    listProductPickerOptions({ onlyStatus: "active", includeCustomised: true }),
  ]);

  return (
    <SettingsFaqPage
      initialData={{
        categories: { ok: true, rows: categories },
        items: { ok: true, rows: items },
      }}
      products={products}
      canEdit={hasPermission(ctx, "faq-edit")}
    />
  );
}
