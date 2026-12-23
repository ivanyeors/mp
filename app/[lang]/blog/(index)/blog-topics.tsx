import { BlogLabels } from "@/components/blog/blog-filters";
import { JsonLdScript } from "@/components/seo/json-ld-script";
import { blogLabelsInUse } from "@/lib/blog-categories";
import { getBlogPostsFromDb } from "@/lib/blogs";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { localeUrl } from "@/lib/seo";
import { BLOG_DESCRIPTION } from "./blog-metadata";

export async function BlogTopics({ params }: { params: Promise<{ lang: string }> }) {
    const { lang } = await params;
    const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
    const allPosts = await getBlogPostsFromDb({ locale, status: "published" });

    const jsonLd = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: "Mpillow Blogs",
        description: BLOG_DESCRIPTION,
        url: localeUrl(locale, "/blog"),
        hasPart: allPosts.slice(0, 10).map((post) => ({
            "@type": "Article",
            headline: post.title,
            url: localeUrl(locale, `/blog/${post.slug}`),
        })),
    };

    return (
        <>
            <JsonLdScript data={jsonLd} />
            <BlogLabels labels={blogLabelsInUse(allPosts)} />
        </>
    );
}
