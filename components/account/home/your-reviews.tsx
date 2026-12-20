import type { ReactNode } from "react";
import Link from "next/link";
import { BedDouble, Check, Clock, ShieldCheck, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { dayLabel, shortDate } from "@/lib/account-home/dates";
import { googleStep, reviewedProductName, whoseItIs, type GoogleStep, type HomeReviews } from "@/lib/account-home/reviews";
import type { HomePerson, HomePillows } from "@/lib/account-home/tiles";
import type { Locale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";
import type { AccountProductReview } from "@/lib/reviews/account-reviews";
import { cn } from "@/lib/utils";
import { GoogleStepCard } from "./google-step";
import { PointsBadge, Tile, TileHeading } from "./tile";

const count = (n: number) => n.toLocaleString("en-SG");

function sentence(parts: readonly (string | null | false)[]): string {
  const line = parts.filter(Boolean).join(" · ");
  return line.charAt(0).toUpperCase() + line.slice(1);
}

function Chip({ tone, icon: Icon, children }: { tone: "wait" | "shown"; icon: typeof Clock; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium",
        tone === "wait" ? "bg-amber-500/15 text-amber-800 dark:text-amber-200" : "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200",
      )}
    >
      <Icon className="size-3" aria-hidden="true" />
      {children}
    </span>
  );
}

function ReviewRow({
  review,
  people,
  amount,
  pointsOn,
  href,
  card,
}: {
  review: AccountProductReview;
  people: readonly HomePerson[];
  amount: number;
  pointsOn: boolean;
  href: string;
  card: ReactNode;
}) {
  const name = reviewedProductName(review.slug);
  const { whose, arrivedOn } = whoseItIs(review.slug, people);
  const delivered = arrivedOn ? `delivered ${shortDate(arrivedOn)}` : null;
  const sent = review.reviewedAt ? `sent ${dayLabel(review.reviewedAt)}` : null;
  const write = review.state === "none" || review.state === "rejected";
  const payable = amount > 0 && !review.pointsPaid;

  const status =
    review.state === "pending"
      ? sentence([whose, sent, "usually checked within 2 days"])
      : review.state === "approved"
        ? sentence([whose])
        : sentence([whose, delivered, review.state === "none" && "not reviewed yet"]);

  return (
    <li
      data-review={review.slug}
      data-state={review.state}
      className="grid grid-cols-[2.5rem_minmax(0,1fr)] items-start gap-x-3 gap-y-2 py-3 first:pt-0 lg:grid-cols-[2.5rem_minmax(0,1fr)_auto] lg:items-center"
    >
      <span className="flex size-10 items-center justify-center rounded-lg border bg-muted/40 text-muted-foreground" aria-hidden="true">
        <BedDouble className="size-[1.1rem]" />
      </span>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
          {name}
          {review.state === "pending" ? (
            <Chip tone="wait" icon={Clock}>
              Waiting for our check
            </Chip>
          ) : review.state === "approved" ? (
            <Chip tone="shown" icon={Check}>
              {`Shows on the ${name} page`}
            </Chip>
          ) : null}
        </p>
        {status ? <p className="mt-0.5 text-sm text-muted-foreground">{status}</p> : null}
      </div>
      <div className="col-start-2 flex flex-wrap items-center gap-2.5 empty:hidden lg:col-start-3 lg:justify-end">
        {payable && write ? <PointsBadge points={amount} /> : null}
        {payable && review.state === "pending" && review.verified ? <PointsBadge points={amount} suffix="once checked" /> : null}
        {pointsOn && review.pointsEarned > 0 ? (
          <span className="inline-flex items-center gap-1 text-xs font-medium tabular-nums text-muted-foreground">
            <Check className="size-3.5" aria-hidden="true" />
            {`+${count(review.pointsEarned)} earned`}
          </span>
        ) : null}
        {write ? (
          <Button asChild variant="outline" size="sm" className="max-lg:ml-auto max-lg:min-h-11">
            <Link href={`${href}#write-review`} aria-label={`Write a review of the ${name}`}>
              Write a review
            </Link>
          </Button>
        ) : review.state === "approved" ? (
          <Button asChild variant="outline" size="sm" className="max-lg:ml-auto max-lg:min-h-11">
            <Link href={`${href}#reviews`} aria-label={`View your review on the ${name} page`}>
              View
            </Link>
          </Button>
        ) : null}
      </div>
      {card ? <div className="col-span-full lg:hidden">{card}</div> : null}
    </li>
  );
}

function stepCard(step: GoogleStep, points: number, headingId: string): ReactNode {
  const name = reviewedProductName(step.review.slug);
  const sent = step.review.reviewedAt ? ` · sent ${dayLabel(step.review.reviewedAt)}` : "";
  return (
    <GoogleStepCard
      headingId={headingId}
      forLine={`For your ${name} review${sent}`}
      points={points}
      text={step.text}
      url={step.url}
      claimed={step.claimed}
    />
  );
}

export function YourReviews({ reviews, people, locale }: { reviews: HomeReviews; people: readonly HomePerson[]; locale: Locale }) {
  const amount = reviews.amounts.review;
  const step = googleStep(reviews);
  return (
    <Tile name="your-reviews" aria-labelledby="your-reviews-title" className="flex flex-col gap-3">
      <TileHeading
        icon={Star}
        id="your-reviews-title"
        aside={
          amount > 0 ? (
            <span className="shrink-0 text-xs text-muted-foreground">
              <span className="max-lg:hidden">Once per product · </span>
              {`+${count(amount)} each`}
            </span>
          ) : null
        }
      >
        Your reviews
      </TileHeading>
      <div className={cn("grid gap-6", step && "lg:grid-cols-[minmax(0,1fr)_31rem] lg:items-start")}>
        <ul className="divide-y">
          {reviews.products.map((review) => (
            <ReviewRow
              key={review.slug}
              review={review}
              people={people}
              amount={amount}
              pointsOn={reviews.pointsOn}
              href={withLocale(review.path, locale)}
              card={step && step.review.slug === review.slug ? stepCard(step, reviews.amounts.google, "google-step-phone") : null}
            />
          ))}
        </ul>
        {step ? <div className="max-lg:hidden">{stepCard(step, reviews.amounts.google, "google-step-desktop")}</div> : null}
      </div>
      <p className="flex items-start gap-2 border-t pt-3 text-sm text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          Our team checks every review before it shows on the product page.
          {amount > 0 ? " Points land once it's checked, whatever the stars." : null}
        </span>
      </p>
    </Tile>
  );
}

export function yourReviewsSlot(reviews: HomeReviews | null, pillows: HomePillows | null, locale: Locale): ReactNode {
  return reviews ? <YourReviews reviews={reviews} people={pillows?.people ?? []} locale={locale} /> : null;
}
