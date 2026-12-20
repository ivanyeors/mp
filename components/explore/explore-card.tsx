import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import type { Locale } from "@/lib/i18n/locales";
import { EXPLORE_PATH } from "@/lib/routing/explore-route";
import { localeSegment } from "@/lib/i18n/locales";

export const EXPLORE_SCENERY = "/images/landing/explore-scenery.webp";

const LINK =
  "group relative block overflow-hidden rounded-2xl border bg-[#1b1d45] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
const IMAGE_MOTION =
  "transition-transform duration-700 ease-out group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100";

export type ExploreCardLandingCopy = { title: string; body: string; cta: string; image: string; alt: string };

type ExploreCardProps = { locale: Locale } & ({ size: "small" } | ({ size: "landing" } & ExploreCardLandingCopy));

export function exploreHref(locale: Locale): string {
  return `/${localeSegment(locale)}${EXPLORE_PATH}`;
}

export function ExploreCard(props: ExploreCardProps) {
  const href = exploreHref(props.locale);
  if (props.size === "small") {
    return (
      <Link href={href} data-card="explore-small" className={LINK}>
        <Image
          src={EXPLORE_SCENERY}
          alt=""
          fill
          className={`object-cover object-[center_74%] ${IMAGE_MOTION}`}
          sizes="(min-width: 1280px) 1232px, 100vw"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#1b1d45]/85 via-[#1b1d45]/40 to-transparent" aria-hidden="true" />
        <div className="relative flex min-h-28 items-center gap-4 p-5 sm:p-6">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold text-white">Step into Explore</h2>
            <p className="mt-1 max-w-xs text-sm text-white/85">A quiet island by the sea. The sky there follows yours.</p>
          </div>
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-[#1b1d45] transition-colors group-hover:bg-white/90">
            <ArrowRight className="size-5 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
          </span>
        </div>
      </Link>
    );
  }
  const { title, body, cta, image, alt } = props;
  return (
    <Link href={href} className={LINK}>
      <div className="relative aspect-[16/10] overflow-hidden sm:absolute sm:inset-0 sm:aspect-auto">
        <Image
          src={image}
          alt={alt}
          fill
          className="object-cover object-[70%_center] transition-transform duration-700 ease-out group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100 sm:object-[center_74%]"
          sizes="(min-width: 1152px) 1120px, 100vw"
        />
        <div
          className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-[#1b1d45] to-transparent sm:inset-0 sm:h-auto sm:bg-gradient-to-r sm:from-[#1b1d45]/75 sm:via-[#1b1d45]/25"
          aria-hidden="true"
        />
      </div>
      <div className="relative flex flex-col p-6 pt-2 sm:min-h-72 sm:max-w-md sm:justify-center sm:p-10">
        <h2 className="text-2xl font-bold tracking-tight text-white md:text-3xl">{title}</h2>
        <p className="mt-2 leading-relaxed text-white/85">{body}</p>
        <span className="mt-5 inline-flex h-11 w-fit items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-[#1b1d45] transition-colors group-hover:bg-white/90">
          {cta}
          <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
        </span>
      </div>
    </Link>
  );
}
