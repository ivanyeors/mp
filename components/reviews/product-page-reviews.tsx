import { BadgeCheck } from "lucide-react";

import { ReviewComposer } from "@/app/[lang]/shop/[slug]/product-reviews";
import { RatingStars, ReviewStars } from "@/components/shop/review-stars";
import type { Locale } from "@/lib/i18n/locales";
import type { ProductPageReview, ProductPageReviews, ReviewedProductSlug } from "@/lib/reviews/product-page-reviews";
import {
  fillCopy,
  formatReviewDate,
  ratedLabel,
  reviewCountLabel,
  verifiedLabel,
  type ReviewCopy,
} from "@/lib/reviews/review-copy";
import { cn } from "@/lib/utils";

const SHOWN_FIRST = 5;
const DISTRIBUTION_FROM = 5;

export function RatingSummaryLink({
  average,
  count,
  t,
  className,
}: {
  average: number;
  count: number;
  t: ReviewCopy;
  className?: string;
}) {
  if (count < 1) return null;
  return (
    <a
      href="#reviews"
      className={cn(
        "inline-flex items-center gap-2 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline",
        className,
      )}
    >
      <ReviewStars rating={average} size={16} />
      <span aria-hidden="true">
        <span className="font-semibold text-foreground">{average.toFixed(1)}</span> · {reviewCountLabel(t, count)}
      </span>
      <span className="sr-only">{ratedLabel(t, average, count)}</span>
    </a>
  );
}

function ReviewItem({ review, t, locale }: { review: ProductPageReview; t: ReviewCopy; locale: Locale }) {
  const verified = verifiedLabel(t, review);
  return (
    <li className="flex flex-col gap-2 py-5 first:pt-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <RatingStars rating={review.rating} label={fillCopy(t.stars, { rating: review.rating })} size={15} />
        {review.title ? <p className="text-base font-semibold">{review.title}</p> : null}
      </div>
      {review.body ? (
        <p className="whitespace-pre-line text-base leading-relaxed text-foreground/90">{review.body}</p>
      ) : null}
      <p className="text-sm text-muted-foreground">
        {review.author_name} · <time dateTime={review.created_at}>{formatReviewDate(review.created_at, locale)}</time>
      </p>
      {verified ? (
        <p className="inline-flex items-center gap-1 text-sm font-medium text-emerald-700 dark:text-emerald-400">
          <BadgeCheck className="size-4 shrink-0" aria-hidden="true" />
          {verified}
        </p>
      ) : null}
      {review.store_reply ? (
        <div className="ml-3 mt-1 flex flex-col gap-1 border-l-2 border-primary/40 bg-muted/40 px-3 py-2">
          <p className="text-sm font-semibold text-foreground">
            {t.reply}
            {review.store_reply_at ? (
              <span className="font-normal text-muted-foreground">
                {" · "}
                <time dateTime={review.store_reply_at}>{formatReviewDate(review.store_reply_at, locale)}</time>
              </span>
            ) : null}
          </p>
          <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{review.store_reply}</p>
        </div>
      ) : null}
    </li>
  );
}

function Distribution({ data, t }: { data: ProductPageReviews; t: ReviewCopy }) {
  return (
    <ul aria-label={t.breakdown} className="flex flex-col gap-1.5">
      {data.distribution.map((row) => (
        <li key={row.stars} className="grid grid-cols-[3.5rem_1fr_2rem] items-center gap-2 text-sm">
          <span className="text-muted-foreground">
            {row.stars === 1 ? t.starRowOne : fillCopy(t.starRow, { stars: row.stars })}
          </span>
          <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-muted">
            <span
              className="block h-full rounded-full bg-amber-400"
              style={{ width: `${data.count ? Math.round((row.count / data.count) * 100) : 0}%` }}
            />
          </span>
          <span className="text-right tabular-nums text-muted-foreground">{row.count}</span>
        </li>
      ))}
    </ul>
  );
}

export function ProductPageReviewsSection({
  data,
  slug,
  t,
  locale,
}: {
  data: ProductPageReviews;
  slug: ReviewedProductSlug;
  t: ReviewCopy;
  locale: Locale;
}) {
  const first = data.reviews.slice(0, SHOWN_FIRST);
  const rest = data.reviews.slice(SHOWN_FIRST);
  return (
    <section
      id="reviews"
      aria-labelledby="reviews-title"
      data-typography-scope="app"
      className="scroll-mt-24 border-t px-4 py-12 md:px-6 md:py-16"
    >
      <div className="grid gap-10 md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] md:gap-14">
        <div className="flex flex-col gap-5">
          <h2 id="reviews-title" className="text-2xl font-semibold tracking-tight md:text-3xl">
            {t.title}
          </h2>
          {data.count > 0 ? (
            <div className="flex items-center gap-4">
              <span aria-hidden="true" className="text-5xl font-bold tabular-nums">
                {data.average.toFixed(1)}
              </span>
              <div className="flex flex-col gap-1">
                <ReviewStars rating={data.average} size={18} />
                <span aria-hidden="true" className="text-sm text-muted-foreground">
                  {reviewCountLabel(t, data.count)}
                </span>
                <span className="sr-only">{ratedLabel(t, data.average, data.count)}</span>
              </div>
            </div>
          ) : null}
          {data.count >= DISTRIBUTION_FROM ? <Distribution data={data} t={t} /> : null}
          <p className="text-sm text-muted-foreground">{t.checked}</p>
          {data.count > 0 ? (
            <a
              href="#write-review"
              className="inline-flex h-9 items-center justify-center self-start rounded-md border px-4 text-sm font-medium shadow-xs hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {t.writeReview}
            </a>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          {data.count > 0 ? (
            <ul className="flex flex-col divide-y">
              {first.map((review) => (
                <ReviewItem key={review.id} review={review} t={t} locale={locale} />
              ))}
            </ul>
          ) : (
            <div className="rounded-lg border border-dashed p-6 text-center">
              <p className="font-medium">{t.empty}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {fillCopy(t.emptyHint, { product: t.products[slug] })}
              </p>
            </div>
          )}
          {rest.length ? (
            <details className="group">
              <summary className="inline-flex h-9 cursor-pointer list-none items-center rounded-md border px-4 text-sm font-medium shadow-xs hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                <span className="group-open:hidden">{fillCopy(t.showAll, { count: data.count })}</span>
                <span className="hidden group-open:inline">{t.showFewer}</span>
              </summary>
              <ul className="mt-5 flex flex-col divide-y border-t pt-5">
                {rest.map((review) => (
                  <ReviewItem key={review.id} review={review} t={t} locale={locale} />
                ))}
              </ul>
            </details>
          ) : null}
          <div id="write-review" className="scroll-mt-24">
            <ReviewComposer productId={data.productId} />
          </div>
        </div>
      </div>
    </section>
  );
}
