import Link from "next/link";
import { Star } from "lucide-react";
import type { ReviewAggregate } from "@/lib/seo/review-aggregate";

export function ReviewStars({
  rating,
  size = 16,
  className = "",
}: {
  rating: number;
  size?: number;
  className?: string;
}) {
  return (
    <div className={`flex items-center gap-0.5 ${className}`} aria-hidden>
      {[1, 2, 3, 4, 5].map((n) => {
        const filled = n <= Math.round(rating);
        return (
          <Star
            key={n}
            style={{ width: size, height: size }}
            className={
              filled ? "text-amber-400 fill-amber-400" : "text-muted-foreground/30"
            }
          />
        );
      })}
    </div>
  );
}

export function RatingStars({ rating, label, size = 16 }: { rating: number; label: string; size?: number }) {
  return (
    <div className="inline-flex shrink-0">
      <ReviewStars rating={rating} size={size} />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function ProductRatingBadge({
  aggregate,
  size = 14,
  href,
  label,
}: {
  aggregate: ReviewAggregate;
  size?: number;
  href?: string;
  label?: string;
}) {
  if (aggregate.count < 1) return null;

  const content = (
    <>
      <ReviewStars rating={aggregate.average} size={size} />
      <span aria-hidden={label ? true : undefined}>
        {aggregate.average.toFixed(1)} ({aggregate.count})
      </span>
      {label ? <span className="sr-only">{label}</span> : null}
    </>
  );
  return href ? (
    <Link
      href={href}
      className="inline-flex items-center gap-1.5 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
    >
      {content}
    </Link>
  ) : (
    <div className="flex items-center gap-1.5 text-sm text-muted-foreground">{content}</div>
  );
}
