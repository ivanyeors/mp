"use client";

import { use, type ReactNode } from "react";

import { WaitingForPage } from "@/components/followed-links";
import { BlogSkeleton, ProductSkeleton, ShopSkeleton } from "@/components/skeletons/page-skeletons";
import { stripLocale } from "@/lib/i18n/routing";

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
  const waitingFor = use(WaitingForPage);
  const skeleton = waitingFor ? skeletonFor(waitingFor) : null;
  if (!skeleton) return null;
  return (
    <>
      <style>{"[data-page-skeleton] ~ * { display: none !important; }"}</style>
      <div data-page-skeleton="">{skeleton}</div>
    </>
  );
}
