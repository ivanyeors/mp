"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { stripLocale } from "@/lib/i18n/routing";

const inAdminPanel = (pathname: string) => /^\/settings(\/|$)/.test(stripLocale(pathname));

export function useRefreshOnLeavingAdmin() {
  const router = useRouter();

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (link && link.origin === location.origin && !inAdminPanel(link.pathname)) router.refresh();
    };
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, [router]);
}
