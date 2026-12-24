import type { Metadata } from "next";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/lib/i18n/locales";
import { blogIndexMetadata } from "./blog-metadata";
import { BlogResults } from "./blog-results";

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    return blogIndexMetadata((await params).lang, false);
}

export default async function BlogHubPage({ params }: Props) {
    const { lang } = await params;
    return <BlogResults locale={isSupportedLocale(lang) ? lang : DEFAULT_LOCALE} />;
}
