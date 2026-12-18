import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  getProductBySlug,
  resolveProductContent,
  getProductPriceRange,
} from "@/lib/ecommerce/products";
import {
  buildPageMetadata,
  buildProductJsonLd,
  buildBreadcrumbJsonLd,
  productBreadcrumbTrail,
  buildFaqPageJsonLd,
  getReviewAggregate,
} from "@/lib/seo";
import { getPageFaq, productSurfaceKey, stripMarkdownForSchema } from "@/lib/page-faq";
import { JsonLdScript } from "@/components/seo/json-ld-script";
import { productMetaDescription } from "@/lib/seo/page-meta";
import { productPageTitle } from "@/lib/seo/product-seo";
import { configuratorPath } from "@/lib/ecommerce/configurator-path";
import type { Locale } from "@/lib/i18n/locales";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/lib/i18n/locales";

interface Props {
  params: Promise<{ lang: string; slug: string }>;
  children: React.ReactNode;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, slug } = await params;
  const product = await getProductBySlug(slug);

  if (!product || product.status !== "active") {
    return { title: "Product Not Found", alternates: null };
  }

  const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
  const content = resolveProductContent(product, locale);
  const imageUrl = product.images?.[0]?.url;

  const name = content.seo_title || content.title || product.slug;
  const title = productPageTitle(name);

  return buildPageMetadata({
    title,
    description: productMetaDescription(content, locale),
    path: `/shop/${slug}`,
    lang: locale,
    image: imageUrl,
    keywords: content.seo_keywords ?? [],
    type: "website",
    copyOf: configuratorPath(product.product_type) ?? undefined,
  });
}

export default async function ProductLayout({ params, children }: Props) {
  const { lang, slug } = await params;
  const product = await getProductBySlug(slug);

  if (!product || product.status !== "active") notFound();

  const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
  const content = resolveProductContent(product, locale);
  const priceRange = getProductPriceRange(product.variants ?? []);
  const reviews = await getReviewAggregate(product.id);

  const title = content.title || product.slug;
  const description = content.description ?? "";
  const canonicalisedElsewhere = configuratorPath(product.product_type) !== null;

  const productJsonLd = canonicalisedElsewhere
    ? null
    : buildProductJsonLd({ product, lang: locale, slug, title, description, priceRange, reviews });
  const breadcrumbJsonLd = canonicalisedElsewhere
    ? null
    : buildBreadcrumbJsonLd(locale, productBreadcrumbTrail({ lang: locale, product, title }));

  // ponytail: FAQPage must live in layout with Product JSON-LD — page-level scripts stream into RSC flight only
  const pageFaqSet = await getPageFaq(productSurfaceKey(product.id), locale);
  const faqJsonLd =
    pageFaqSet && pageFaqSet.items.length > 0
      ? buildFaqPageJsonLd(
          pageFaqSet.items.map((item) => ({
            question: item.question,
            answer: stripMarkdownForSchema(item.answer),
          }))
        )
      : null;

  return (
    <>
      {productJsonLd ? <JsonLdScript data={productJsonLd} /> : null}
      {breadcrumbJsonLd ? <JsonLdScript data={breadcrumbJsonLd} /> : null}
      {faqJsonLd ? <JsonLdScript data={faqJsonLd} /> : null}
      {children}
    </>
  );
}
