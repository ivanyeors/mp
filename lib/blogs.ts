import { unstable_cache } from 'next/cache';
import { tableTag } from '@/lib/cache/public-tables';
import { supabaseAdmin } from '@/lib/supabase/server';
import { keepOutOfPageCache } from '@/lib/supabase/tagged-fetch';
import { DEFAULT_LOCALE } from '@/lib/i18n/locales';
import { blogSlugFate } from '@/lib/blog-redirects';

export type BlogLocalizedContent = {
    title: string;
    sub_header?: string;
    description: string;
    body: string;
    seo_answer?: string;
    seo_keywords?: string[];
};

export type BlogPostRow = {
    id: string;
    slug: string;
    status: 'draft' | 'published' | 'unpublished';
    content: Record<string, BlogLocalizedContent>;
    image_url: string | null;
    author: string;
    published_at: string | null;
    created_at: string;
    updated_at: string;
    content_updated_at?: string | null;
    labels: string[];
};

export type BlogPost = {
    id: string;
    slug: string;
    status: string;
    title: string;
    sub_header: string;
    description: string;
    body: string;
    image_url: string | null;
    author: string;
    published_at: string | null;
    created_at: string;
    updated_at: string;
    content_updated_at: string | null;
    seo_keywords: string[];
    seo_answer?: string;
    labels: string[];
    content_locale: string;
    locales: string[];
};

export function resolveLocale(row: BlogPostRow, locale: string): BlogPost {
    const locales = Object.keys(row.content).filter((l) => row.content[l]?.title?.trim() || row.content[l]?.body?.trim());
    const contentLocale = [locale, DEFAULT_LOCALE].find((l) => locales.includes(l)) ?? locales[0] ?? locale;
    const loc = row.content[contentLocale] ?? row.content[locale] ?? row.content[DEFAULT_LOCALE] ?? Object.values(row.content)[0];
    return {
        id: row.id,
        slug: row.slug,
        status: row.status,
        content_locale: contentLocale,
        locales,
        title: loc?.title ?? '',
        sub_header: loc?.sub_header ?? '',
        description: loc?.description ?? '',
        body: loc?.body ?? '',
        seo_answer: loc?.seo_answer,
        image_url: row.image_url,
        author: row.author,
        published_at: row.published_at,
        created_at: row.created_at,
        updated_at: row.updated_at,
        content_updated_at: row.content_updated_at ?? null,
        seo_keywords: loc?.seo_keywords ?? [],
        labels: row.labels ?? [],
    };
}

export const BLOG_POSTS_TAG = "blog-posts";

const readPublishedBlogRows = unstable_cache(
    async (): Promise<BlogPostRow[]> => {
        const { data, error } = await supabaseAdmin()
            .from("blog_posts")
            .select('*')
            .eq('status', 'published')
            .order('published_at', { ascending: false, nullsFirst: false });
        if (error) throw new Error(error.message);
        return (data ?? []) as BlogPostRow[];
    },
    ['blog-posts-published'],
    { tags: [BLOG_POSTS_TAG, tableTag("blog_posts")], revalidate: 60 },
);

async function publishedBlogRows(): Promise<BlogPostRow[]> {
    try {
        return await readPublishedBlogRows();
    } catch (error) {
        console.error('publishedBlogRows error:', error instanceof Error ? error.message : error);
        await keepOutOfPageCache();
        return [];
    }
}

export async function getBlogPostsFromDb(opts?: { locale?: string; status?: string }): Promise<BlogPost[]> {
    const locale = opts?.locale ?? DEFAULT_LOCALE;
    if (opts?.status === 'published') {
        const rows = await publishedBlogRows();
        return rows.filter((row) => !blogSlugFate(row.slug)).map((row) => resolveLocale(row, locale));
    }
    const admin = supabaseAdmin();
    let query = admin.from('blog_posts').select('*').order('published_at', { ascending: false, nullsFirst: false });

    if (opts?.status) {
        query = query.eq('status', opts.status);
    }

    const { data, error } = await query;
    if (error) {
        console.error('getBlogPostsFromDb error:', error.message);
        return [];
    }
    return (data as BlogPostRow[]).filter((row) => !blogSlugFate(row.slug)).map((row) => resolveLocale(row, locale));
}

export async function getPublishedBlogPostBySlug(slug: string, locale?: string): Promise<BlogPost | null> {
    const row = (await publishedBlogRows()).find((candidate) => candidate.slug === slug);
    return row ? resolveLocale(row, locale ?? DEFAULT_LOCALE) : null;
}

export async function getAllBlogPostsRaw(): Promise<BlogPostRow[]> {
    const admin = supabaseAdmin();
    const { data, error } = await admin
        .from('blog_posts')
        .select('*')
        .order('created_at', { ascending: false });

    if (error) {
        console.error('getAllBlogPostsRaw error:', error.message);
        return [];
    }
    return (data ?? []) as BlogPostRow[];
}


export type AdminBlogListRow = Pick<
    BlogPostRow,
    'id' | 'slug' | 'status' | 'content' | 'image_url' | 'author' | 'published_at' | 'created_at'
>;

export async function listAdminBlogPosts(status?: string | null): Promise<AdminBlogListRow[]> {
    const admin = supabaseAdmin();
    let query = admin
        .from('blog_posts')
        .select('id, slug, status, content, image_url, author, published_at, created_at')
        .order('created_at', { ascending: false })
        .limit(500);
    if (status) query = query.eq('status', status);

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data ?? []) as AdminBlogListRow[];
}

export async function getAdminBlogPostById(
    id: string,
): Promise<{ row: BlogPostRow | null; error: string | null }> {
    const admin = supabaseAdmin();
    const { data, error } = await admin.from('blog_posts').select('*').eq('id', id).single();
    if (error) return { row: null, error: error.message };
    return { row: data as BlogPostRow, error: null };
}
