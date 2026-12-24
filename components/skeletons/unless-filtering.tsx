"use client";

import { use, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";

const KEEP_WHAT_IS_SHOWN = new Promise<never>(() => {});

export function changesFilterOnly(to: { pathname: string; search: string }, shown: { pathname: string; search: string }): boolean {
  return to.pathname === shown.pathname && new URLSearchParams(to.search).toString() !== new URLSearchParams(shown.search).toString();
}

export function UnlessFiltering({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "";
  const search = useSearchParams()?.toString() ?? "";
  if (typeof window !== "undefined" && changesFilterOnly({ pathname, search }, window.location)) use(KEEP_WHAT_IS_SHOWN);
  return children;
}
