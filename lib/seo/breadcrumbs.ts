import { getMessages } from "@/lib/i18n/messages";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { localeUrl } from "@/lib/seo/locale-url";
import type { Product } from "@/lib/types/ecommerce";

export type Crumb = {
  name: string;
  path: string;
  visibleOnly?: boolean;
};

export type CrumbLabels = { home: string; shop: string; blog: string; faq: string };

export function crumbLabels(lang: string): CrumbLabels {
  const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
  const m = getMessages(locale);
  return { home: m.breadcrumbs.home, shop: m.shop.title, blog: m.breadcrumbs.blog, faq: m.breadcrumbs.faq };
}

export function homeCrumb(lang: string): Crumb {
  return { name: crumbLabels(lang).home, path: "/" };
}

export function buildBreadcrumbJsonLd(lang: string, trail: readonly Crumb[]): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail
      .filter((crumb) => !crumb.visibleOnly)
      .map((crumb, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: crumb.name,
        item: localeUrl(lang, crumb.path === "/" ? "" : crumb.path),
      })),
  };
}

export function productBreadcrumbTrail(input: { lang: string; product: Product; title: string }): Crumb[] {
  const labels = crumbLabels(input.lang);
  const category = input.product.category;
  const categoryName = category
    ? category.content?.[input.lang]?.name ?? category.content?.[DEFAULT_LOCALE]?.name
    : undefined;
  return [
    { name: labels.home, path: "/" },
    { name: labels.shop, path: "/shop" },
    ...(category && categoryName
      ? [{ name: categoryName, path: `/shop?category=${encodeURIComponent(category.slug)}`, visibleOnly: true }]
      : []),
    { name: input.title, path: `/shop/${input.product.slug}` },
  ];
}

export function articleBreadcrumbTrail(input: { lang: string; slug: string; title: string }): Crumb[] {
  const labels = crumbLabels(input.lang);
  return [
    { name: labels.home, path: "/" },
    { name: labels.blog, path: "/blog" },
    { name: input.title, path: `/blog/${input.slug}` },
  ];
}
