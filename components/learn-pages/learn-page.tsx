import Link from "next/link";

import { BookAppointmentButton } from "@/components/book-appointment-button";
import { LearnPageLede, LearnPageSections } from "@/components/learn-pages/learn-page-sections";
import { ProductPageReviewsSection, RatingSummaryLink } from "@/components/reviews/product-page-reviews";
import { PageBreadcrumbs } from "@/components/seo/page-breadcrumbs";
import { Button } from "@/components/ui/button";
import { ServiceCopyProvider } from "@/hooks/use-service-copy";
import type { Locale } from "@/lib/i18n/locales";
import { getMessages } from "@/lib/i18n/messages";
import { withLocale } from "@/lib/i18n/routing";
import { loadServiceCopyValues } from "@/lib/pricing/service-copy";
import { loadProductPageReviews, reviewedProductForLearnPage } from "@/lib/reviews/product-page-reviews";
import { homeCrumb } from "@/lib/seo/breadcrumbs";
import { learnPageMeta, learnPagePath, type LearnPageKey } from "@/lib/seo/learn-pages";
import { supabaseAdmin } from "@/lib/supabase/server";

export type LearnPageActions = {
  primary: { href: string; label: string };
  bookLabel?: string;
  secondary?: { href: string; label: string };
};

function Actions({ actions, locale }: { actions: LearnPageActions; locale: Locale }) {
  return (
    <div className="flex flex-wrap gap-3">
      <Button asChild size="lg">
        <Link href={withLocale(actions.primary.href, locale)}>{actions.primary.label}</Link>
      </Button>
      {actions.bookLabel ? (
        <BookAppointmentButton variant="outline" className="h-10 px-6">
          {actions.bookLabel}
        </BookAppointmentButton>
      ) : null}
      {actions.secondary ? (
        <Button asChild size="lg" variant="ghost">
          <Link href={withLocale(actions.secondary.href, locale)}>{actions.secondary.label}</Link>
        </Button>
      ) : null}
    </div>
  );
}

export async function LearnPage({
  page,
  locale,
  actions,
  children,
}: {
  page: LearnPageKey;
  locale: Locale;
  actions: LearnPageActions;
  children?: React.ReactNode;
}) {
  const meta = learnPageMeta(page, locale);
  const reviewed = reviewedProductForLearnPage(page);
  const [serviceCopy, reviews] = await Promise.all([
    loadServiceCopyValues(supabaseAdmin()),
    reviewed
      ? loadProductPageReviews(reviewed).catch((err: unknown) => {
          console.error("[learn-page] reviews read failed", err instanceof Error ? err.message : err);
          return null;
        })
      : null,
  ]);
  const t = getMessages(locale).reviews;
  return (
    <article className="mx-auto w-full max-w-6xl pb-16">
      <header className="px-4 pt-8 md:px-6 md:pt-12">
        <PageBreadcrumbs
          trail={[homeCrumb(locale), { name: meta.crumb, path: learnPagePath(page) }]}
          locale={locale}
          className="mb-6"
        />
        <h1 className="text-3xl font-bold tracking-tight md:text-4xl">{meta.h1}</h1>
        <LearnPageLede page={page} className="mt-4 max-w-3xl text-lg leading-relaxed text-muted-foreground" />
        {reviews ? <RatingSummaryLink average={reviews.average} count={reviews.count} t={t} className="mt-3" /> : null}
        <div className="mt-6">
          <Actions actions={actions} locale={locale} />
        </div>
      </header>
      <ServiceCopyProvider values={serviceCopy}>
        <LearnPageSections page={page} className="pb-0" />
        {children}
      </ServiceCopyProvider>
      {reviewed && reviews ? <ProductPageReviewsSection data={reviews} slug={reviewed} t={t} locale={locale} /> : null}
      <footer className="border-t px-4 pt-8 md:px-6">
        <Actions actions={actions} locale={locale} />
      </footer>
    </article>
  );
}
