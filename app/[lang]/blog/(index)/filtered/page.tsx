import type { Metadata } from "next";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/lib/i18n/locales";
import { blogIndexMetadata } from "../blog-metadata";
import { BlogResults } from "../blog-results";

export const dynamic = "force-dynamic";

type Props = {
    params: Promise<{ lang: string }>;
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
    const [{ lang }, query] = await Promise.all([params, searchParams]);
    return blogIndexMetadata(lang, Boolean(query.label || query.q));
}

export default async function FilteredBlogPage({ params, searchParams }: Props) {
    const [{ lang }, query] = await Promise.all([params, searchParams]);
    return (
        <BlogResults
            locale={isSupportedLocale(lang) ? lang : DEFAULT_LOCALE}
            q={typeof query.q === "string" ? query.q : ""}
            activeLabel={typeof query.label === "string" ? query.label : ""}
        />
    );
}
