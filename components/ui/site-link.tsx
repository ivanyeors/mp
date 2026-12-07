"use client";

import Link from "next/link";
import type { ComponentProps } from "react";

import { withLocale } from "@/lib/i18n/routing";
import { useI18n } from "@/lib/i18n/use-i18n";

export function SiteLink({ href, ...props }: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  const { locale } = useI18n();
  return <Link href={withLocale(href, locale)} {...props} />;
}
