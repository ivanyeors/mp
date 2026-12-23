"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

import { BlogSkeleton, ProductSkeleton, ShopSkeleton } from "@/components/skeletons/page-skeletons";
import { useFollowedLink } from "@/hooks/use-followed-link";
import { stripLocale } from "@/lib/i18n/routing";

const SHOW_AFTER_MS = 100;

export function skeletonFor(pathname: string): ReactNode {
  const path = stripLocale(pathname);
  if (path === "/shop") return <ShopSkeleton />;
  if (path === "/blog") {
    return (
      <div className="mx-auto min-h-screen w-full max-w-7xl px-4 py-12 sm:px-6 md:py-20 lg:px-8">
        <BlogSkeleton />
      </div>
    );
  }
  if (/^\/shop\/(?!cart$|checkout$)[^/]+$/.test(path)) return <ProductSkeleton />;
  return null;
}

export function SkeletonOnClick() {
  const waitingFor = useFollowedLink(usePathname(), SHOW_AFTER_MS);
  const skeleton = waitingFor ? skeletonFor(waitingFor) : null;
  if (!skeleton) return null;
  return (
    <>
      <style>{"[data-page-skeleton] ~ * { display: none !important; }"}</style>
      <div data-page-skeleton="">{skeleton}</div>
    </>
  );
}
