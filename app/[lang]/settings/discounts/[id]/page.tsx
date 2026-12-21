import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { requireAdminPage } from "@/lib/auth/admin";
import { getAdminCoupon } from "@/lib/ecommerce/admin/coupons";
import { listProductPickerOptions } from "@/lib/ecommerce/admin/product-picker";
import { getCategoryTree } from "@/lib/ecommerce/categories";
import {
    DiscountEditorClient,
    type CatalogCategory,
    type Coupon,
    type DiscountEditorInitialData,
} from "./discount-editor-client";

export const runtime = "nodejs";

export default async function DiscountEditorPage({
    params,
}: {
    params: Promise<{ lang: string; id: string }>;
}) {
    const { lang, id } = await params;
    const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;

    await requireAdminPage("discounts", locale);

    const isNew = id === "new";
    const [coupon, products, categoryTree] = await Promise.all([
        isNew ? null : getAdminCoupon(id),
        listProductPickerOptions({ includeCustomised: false }),
        getCategoryTree(),
    ]);

    const initialData: DiscountEditorInitialData | undefined =
        isNew || coupon?.ok
            ? { coupon: coupon?.ok === true ? { ok: true, row: coupon.row as Coupon } : null }
            : undefined;

    return (
        <DiscountEditorClient
            initialData={initialData}
            catalog={{ products, categories: categoryTree as CatalogCategory[] }}
        />
    );
}
