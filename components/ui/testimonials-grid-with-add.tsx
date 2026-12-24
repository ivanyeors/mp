"use client";

import { useCallback, useRef, useState } from "react";
import Image from "next/image";
import { Plus, Star } from "lucide-react";

import { Carousel } from "@/components/ui/apple-cards-carousel";
import { Card, CardContent } from "@/components/ui/card";
import { useNearScreen } from "@/hooks/use-near-screen";
import type { Testimonial } from "@/lib/google/fallback-testimonials";
import { cn } from "@/lib/utils";

function Stars({ rating = 5 }: { rating?: number }) {
  const filled = Math.max(0, Math.min(5, Math.round(rating)));
  return (
    <div className="mb-4 flex items-center gap-1" aria-label={`${filled} out of 5 stars`}>
      {Array.from({ length: 5 }).map((_, idx) => (
        <Star
          key={idx}
          className={[
            "h-4 w-4",
            idx < filled ? "fill-yellow-400 text-yellow-400" : "text-muted-foreground/40",
          ].join(" ")}
          aria-hidden="true"
        />
      ))}
    </div>
  );
}

function initialsFromName(name: string): string {
  const initials = name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  return initials || "G";
}

/**
 * The reviewer's photo over their initials. The photos come from Google, so they
 * wait (`loading="lazy"`) until the card is near the screen; the shared Avatar
 * fetches its photo as soon as it mounts, in a hidden copy of the cards too.
 */
function ReviewerPhoto({ testimonial: t, loading }: { testimonial: Testimonial; loading: "lazy" | "eager" }) {
  const [state, setState] = useState<"loading" | "loaded" | "failed">(t.avatarSrc ? "loading" : "failed");
  return (
    <span data-slot="avatar" className="relative flex size-12 shrink-0 overflow-hidden rounded-full">
      {state === "loaded" ? null : (
        <span
          data-slot="avatar-fallback"
          aria-hidden={state === "loading" || undefined}
          className="bg-muted flex size-full items-center justify-center rounded-full text-sm font-semibold text-muted-foreground"
        >
          {initialsFromName(t.name)}
        </span>
      )}
      {state === "failed" || !t.avatarSrc ? null : (
        <Image
          data-slot="avatar-image"
          src={t.avatarSrc}
          alt={t.avatarAlt ?? t.name}
          fill
          unoptimized
          loading={loading}
          referrerPolicy="no-referrer"
          onLoad={() => setState("loaded")}
          onError={() => setState("failed")}
        />
      )}
    </span>
  );
}

export function TestimonialCard({
  testimonial: t,
  photoLoading = "lazy",
}: {
  testimonial: Testimonial;
  photoLoading?: "lazy" | "eager";
}) {
  return (
    <Card className="h-full hover:shadow-lg transition-shadow">
      <CardContent className="flex h-full flex-col p-6">
        <Stars rating={t.rating ?? 5} />
        <blockquote className="text-foreground mb-6 text-sm leading-relaxed">
          &quot;{t.quote}&quot;
        </blockquote>
        {/* mt-auto: in an equal-height carousel row the author lines up along the bottom */}
        <div className="mt-auto flex items-center gap-3">
          <ReviewerPhoto testimonial={t} loading={photoLoading} />
          <div>
            <p className="font-semibold">{t.name}</p>
            <p className="text-muted-foreground text-sm">{t.title}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function AddReviewCard({
  writeReviewUrl,
  className,
}: {
  writeReviewUrl: string;
  className?: string;
}) {
  return (
    <a
      href={writeReviewUrl}
      target="_blank"
      rel="noreferrer"
      aria-label="Write a review on Google (opens in a new tab)"
      className={cn("block", className)}
    >
      <Card className="h-full border-dashed hover:border-primary hover:bg-accent/50 cursor-pointer transition-all">
        <CardContent className="flex h-full min-h-[280px] flex-col items-center justify-center p-6 text-center">
          <div className="bg-primary/10 mb-4 rounded-full p-4">
            <Plus className="text-primary h-8 w-8" aria-hidden="true" />
          </div>
          <h3 className="mb-2 text-lg font-semibold">Add your review</h3>
          <p className="text-muted-foreground text-sm">Share your Mpillow experience on Google.</p>
        </CardContent>
      </Card>
    </a>
  );
}

export function TestimonialsGridWithAdd({
  testimonials,
  writeReviewUrl = "https://share.google/92zAQnQWGM1SBCFh9",
}: {
  testimonials: Testimonial[];
  writeReviewUrl?: string;
}) {
  return (
    <div className="columns-1 md:columns-2 lg:columns-3 [column-gap:1.5rem]">
      {testimonials.map((t) => (
        <div key={t.name} className="mb-6 break-inside-avoid">
          <TestimonialCard testimonial={t} />
        </div>
      ))}

      <AddReviewCard writeReviewUrl={writeReviewUrl} className="mb-6 break-inside-avoid" />
    </div>
  );
}

/**
 * The same cards as a side-scrolling row with arrows below (the landing pages'
 * `Carousel`), for phones, where a single column of long reviews walls the page.
 */
export function TestimonialsCarouselWithAdd({
  testimonials,
  writeReviewUrl = "https://share.google/92zAQnQWGM1SBCFh9",
}: {
  testimonials: Testimonial[];
  writeReviewUrl?: string;
}) {
  // ~82vw: the next card peeks in at the edge, so the row reads as scrollable.
  const itemClassName = "h-full w-[82vw] max-w-sm";
  // A lazy photo inside a side-scroller waits until its own card is swiped in,
  // so once the row is near, every photo in it loads.
  const rowRef = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useNearScreen(rowRef, useCallback(() => setNear(true), []));
  return (
    <div ref={rowRef}>
      <Carousel
        itemsContainerClassName="w-full px-0 mx-0 max-w-none"
        items={[
          ...testimonials.map((t) => (
            <div key={t.name} className={itemClassName}>
              <TestimonialCard testimonial={t} photoLoading={near ? "eager" : "lazy"} />
            </div>
          )),
          <AddReviewCard key="add-review" writeReviewUrl={writeReviewUrl} className={itemClassName} />,
        ]}
      />
    </div>
  );
}
