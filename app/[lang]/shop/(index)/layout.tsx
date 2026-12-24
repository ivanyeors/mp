import { ShopFilters } from "@/components/shop/shop-filters";
import { ShopSearchForm } from "@/components/shop/shop-search-form";
import { getMessages } from "@/lib/i18n/messages";
import type { Locale } from "@/lib/i18n/locales";

export default async function ShopIndexLayout({
  children,
  count,
  params,
}: {
  children: React.ReactNode;
  count: React.ReactNode;
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  const m = getMessages(lang as Locale);

  return (
    <div className="container mx-auto max-w-7xl space-y-8 px-4 py-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{m.shop.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{count}</p>
        </div>

        <ShopSearchForm
          placeholder={m.shop.searchPlaceholder}
        />
      </div>

      <ShopFilters />

      {children}
    </div>
  );
}
