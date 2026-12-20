import { HomeReviewCards } from "@/components/reviews/home-review-cards";
import { StoriesSectionClient } from "@/components/sections/stories-section-client";
import { getGooglePlaceTestimonials } from "@/lib/google/places-reviews";
import { FALLBACK_TESTIMONIALS, type Testimonial } from "@/lib/google/fallback-testimonials";
import type { Locale } from "@/lib/i18n/locales";
import { getMessages } from "@/lib/i18n/messages";
import { loadHomeReviews, type HomeReview } from "@/lib/reviews/product-page-reviews";

const DEFAULT_WRITE_REVIEW_URL = "https://share.google/92zAQnQWGM1SBCFh9";

export async function StoriesSection({
  title,
  subtitle,
  locale,
  preview = false,
}: {
  title: string;
  subtitle: string;
  locale: Locale;
  preview?: boolean;
}) {
  let testimonials: Testimonial[] = [];
  let shopReviews: HomeReview[] = [];
  if (!preview) {
    [testimonials, shopReviews] = await Promise.all([
      getGooglePlaceTestimonials({ limit: 20 }).catch(() => []),
      loadHomeReviews().catch((err: unknown) => {
        console.error("[stories] shop reviews read failed", err instanceof Error ? err.message : err);
        return [];
      }),
    ]);
  }

  return (
    <StoriesSectionClient
      title={title}
      subtitle={subtitle}
      testimonials={testimonials.length ? testimonials : FALLBACK_TESTIMONIALS}
      writeReviewUrl={DEFAULT_WRITE_REVIEW_URL}
      lead={<HomeReviewCards reviews={shopReviews} t={getMessages(locale).reviews} locale={locale} />}
    />
  );
}
