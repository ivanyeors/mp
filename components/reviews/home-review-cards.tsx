import Link from "next/link";
import { BadgeCheck } from "lucide-react";

import { RatingStars } from "@/components/shop/review-stars";
import type { Locale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";
import { REVIEWED_PRODUCTS, type HomeReview } from "@/lib/reviews/product-page-reviews";
import { fillCopy, formatReviewDate, verifiedLabel, type ReviewCopy } from "@/lib/reviews/review-copy";

export function HomeReviewCards({ reviews, t, locale }: { reviews: HomeReview[]; t: ReviewCopy; locale: Locale }) {
  if (!reviews.length) return null;
  return (
    <ul data-typography-scope="app" className="grid grid-cols-1 gap-4 md:grid-cols-3">
      {reviews.map((review) => {
        const product = t.products[review.slug];
        const verified = verifiedLabel(t, review);
        return (
          <li key={review.id}>
            <article className="flex h-full flex-col gap-3 rounded-xl border bg-card p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{product}</p>
              <RatingStars rating={review.rating} label={fillCopy(t.stars, { rating: review.rating })} />
              {review.title ? <p className="font-semibold leading-snug">{review.title}</p> : null}
              <blockquote className="line-clamp-5 whitespace-pre-line text-sm leading-relaxed text-foreground/90">
                {review.body}
              </blockquote>
              <div className="mt-auto flex flex-col gap-1 pt-1">
                <p className="text-xs text-muted-foreground">
                  {review.author_name} ·{" "}
                  <time dateTime={review.created_at}>{formatReviewDate(review.created_at, locale)}</time>
                </p>
                {verified ? (
                  <p className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    <BadgeCheck className="size-3.5 shrink-0" aria-hidden="true" />
                    {verified}
                  </p>
                ) : null}
              </div>
              <Link
                href={`${withLocale(REVIEWED_PRODUCTS[review.slug].path, locale)}#reviews`}
                className="text-sm font-medium text-primary underline-offset-4 hover:underline"
              >
                {fillCopy(t.readReviews, { product })}
              </Link>
            </article>
          </li>
        );
      })}
    </ul>
  );
}
