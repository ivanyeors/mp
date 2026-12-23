import { notFound } from "next/navigation";
import { PageFaqSectionView } from "@/components/page-faq/page-faq-section";
import { getProductBySlug, getProducts, resolveProductContent } from "@/lib/ecommerce/products";
import { getPageFaq, productSurfaceKey } from "@/lib/page-faq";
import { readApprovedReviews } from "@/lib/reviews/approved-reviews";
import { resolveAnswerLede } from "@/lib/seo/answer-lede";
import { productBreadcrumbTrail } from "@/lib/seo/breadcrumbs";
import { BreadcrumbTrailNav } from "@/components/seo/page-breadcrumbs";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { slideInPageForProduct } from "@/lib/slide-in-pages/pages";
import { LearnPageSections } from "@/components/learn-pages/learn-page-sections";
import { ProductDetailClient } from "./product-detail-client";
import type { Product } from "@/lib/types/ecommerce";

interface Props {
  params: Promise<{ lang: string; slug: string }>;
  initialVariantId?: string;
}

export async function ProductDetail({ params, initialVariantId }: Props) {
  const { lang, slug } = await params;
  const product = await getProductBySlug(slug);

  if (!product || product.status !== "active") {
    notFound();
  }

  // ponytail: a failed reviews read shows "No reviews yet", as the client fetch did; an error state is the upgrade.
  const reviewsRead = readApprovedReviews(product.id).then(
    (r) => r.rows,
    (err: unknown) => {
      console.error("[shop/product] reviews read failed", err instanceof Error ? err.message : err);
      return [];
    },
  );
  const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
  const content = resolveProductContent(product, locale);
  const answerLede = resolveAnswerLede({
    seo_answer: content.seo_answer,
    seo_description: content.seo_description,
    description: content.description,
  });

  let relatedProducts: Product[] = [];
  if (product.category_id) {
    const { products } = await getProducts({
      status: "active",
      category_id: product.category_id,
      limit: 5,
    }).catch((error: unknown) => {
      console.error("[shop/product] related products read failed", error instanceof Error ? error.message : error);
      return { products: [] };
    });
    relatedProducts = products
      .filter((p) => p.id !== product.id)
      .slice(0, 4);
  }

  const pageFaqSet = await getPageFaq(productSurfaceKey(product.id), locale);
  const reviews = await reviewsRead;
  const learnMorePage = slideInPageForProduct(product.slug);

  return (
    <ProductDetailClient
      product={product}
      initialVariantId={initialVariantId}
      relatedProducts={relatedProducts}
      reviews={reviews}
      lang={lang}
      answerLede={answerLede}
      breadcrumbs={
        <BreadcrumbTrailNav
          trail={productBreadcrumbTrail({ lang: locale, product, title: content.title || product.slug })}
          locale={locale}
          currentClassName="max-w-[180px]"
        />
      }
      learnMore={learnMorePage ? <LearnPageSections page={learnMorePage} className="-mx-4 pb-0 md:-mx-6" /> : null}
      pageFaq={
        pageFaqSet && pageFaqSet.items.length > 0 ? (
          <PageFaqSectionView
            title={pageFaqSet.title}
            items={pageFaqSet.items}
            locale={locale}
            withJsonLd={false}
          />
        ) : null
      }
    />
  );
}
