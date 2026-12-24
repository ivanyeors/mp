import type { Metadata } from "next";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/lib/i18n/locales";
import { buildPageMetadata } from "@/lib/seo";

export const BLOG_DESCRIPTION =
    "Read our latest articles on sleeping positions, neck support and choosing the right pillow in Singapore.";

export function blogIndexMetadata(lang: string, filtered: boolean): Metadata {
    return buildPageMetadata({
        title: "Better sleep guidance from our blog",
        description: BLOG_DESCRIPTION,
        path: "/blog",
        lang: isSupportedLocale(lang) ? lang : DEFAULT_LOCALE,
        ...(filtered ? { copyOf: "/blog" } : {}),
    });
}
