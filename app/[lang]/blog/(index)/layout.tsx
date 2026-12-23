import { getBlogPostsFromDb } from "@/lib/blogs";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { BlogFilters } from "@/components/blog/blog-filters";
import { localeUrl } from "@/lib/seo";
import { JsonLdScript } from "@/components/seo/json-ld-script";
import { blogLabelsInUse } from "@/lib/blog-categories";
import { BLOG_DESCRIPTION } from "./blog-metadata";

export default async function BlogHubLayout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ lang: string }>;
}) {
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
        <div className="space-y-12">
            <JsonLdScript data={jsonLd} />

            <section className="text-center max-w-3xl mx-auto mb-12">
                <h1 className="text-5xl font-extrabold tracking-tight mb-6 mt-12">
                    Explore <span className="text-primary">Mpillow</span> Blogs
                </h1>
                <p className="text-xl text-muted-foreground">
                    Expert advice, sleep science, and guides on finding the perfect customizable pillow for your needs.
                </p>
            </section>

            <BlogFilters availableLabels={blogLabelsInUse(allPosts)} />

            {children}
        </div>
    );
}
