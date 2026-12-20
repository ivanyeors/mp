import type { Locale } from "@/lib/i18n/locales";
import type { Messages } from "@/lib/i18n/messages/types";
import type { ProductPageReview } from "@/lib/reviews/product-page-reviews";

export type ReviewCopy = Messages["reviews"];

export function fillCopy(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}

export function reviewCountLabel(t: ReviewCopy, count: number): string {
  return count === 1 ? t.reviewCountOne : fillCopy(t.reviewCount, { count });
}

export function ratedLabel(t: ReviewCopy, average: number, count: number): string {
  return fillCopy(t.rated, { average: average.toFixed(1), count: reviewCountLabel(t, count) });
}

export function formatReviewDate(iso: string, locale: Locale): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale === "zh-CN" ? "zh-CN" : "en-SG", {
    timeZone: "Asia/Singapore",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function verifiedLabel(t: ReviewCopy, review: Pick<ProductPageReview, "verified" | "size">): string | null {
  if (!review.verified) return null;
  return review.size ? fillCopy(t.verifiedSize, { size: review.size }) : t.verified;
}
