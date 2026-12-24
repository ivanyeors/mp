import { after, NextResponse } from "next/server";
import { blogPostUrls, pingIndexNow } from "@/lib/seo/indexnow";
import { supabaseAdmin } from "@/lib/supabase/server";
import { DRAFT_ONLY } from "@/lib/supabase/tagged-fetch";
import { requireAdmin } from "@/lib/auth/admin";
import { touchLastUsed } from "@/lib/media-assets";
import { BLOG_POSTS_TAG, getAdminBlogPostById, type BlogLocalizedContent } from "@/lib/blogs";
import { invalidateTag } from "@/lib/cache/invalidate";
import { isEditorialChange, preserveSeoAnswer } from "@/lib/blog-content-merge";
import {
    BLOG_SLUG_MESSAGE,
    BLOG_SLUG_PATTERN,
    blogInputError,
    UpdateBlogSchema,
} from "@/lib/blog-post-input";

export const runtime = "nodejs";

type RouteParams = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: RouteParams) {
    const denied = await requireAdmin("blogs");
    if (denied) return denied;

    const { id } = await params;
    const { row, error } = await getAdminBlogPostById(id);
    if (error) return NextResponse.json({ error }, { status: 404 });
    return NextResponse.json({ ok: true, row });
}

export async function PATCH(req: Request, { params }: RouteParams) {
    const denied = await requireAdmin("blogs-edit");
    if (denied) return denied;

    const { id } = await params;
    const body = await req.json().catch(() => null);
    const parsed = UpdateBlogSchema.safeParse(body);
    if (!parsed.success) {
        return NextResponse.json({ error: blogInputError(parsed.error) }, { status: 400 });
    }

    const updates: Record<string, unknown> = { ...parsed.data };

    let statusBefore: string | undefined;
    if (parsed.data.content || parsed.data.slug || parsed.data.status) {
        const { data: existing } = await supabaseAdmin()
            .from("blog_posts")
            .select("slug, content, status")
            .eq("id", id)
            .maybeSingle();
        statusBefore = existing?.status as string | undefined;
        const renamed = parsed.data.slug !== undefined && parsed.data.slug !== existing?.slug;
        if (renamed && !BLOG_SLUG_PATTERN.test(parsed.data.slug ?? "")) {
            return NextResponse.json({ error: BLOG_SLUG_MESSAGE }, { status: 400 });
        }
        if (parsed.data.content) {
            const before = (existing?.content ?? null) as Record<string, BlogLocalizedContent> | null;
            const content = preserveSeoAnswer(before, parsed.data.content);
            updates.content = content;
            if (isEditorialChange(before, content)) updates.content_updated_at = new Date().toISOString();
        }
    }

    if (parsed.data.status === "published" && !parsed.data.published_at) {
        updates.published_at = new Date().toISOString();
    }

    const notPublic = (status: string | undefined) => status === "draft" || status === "unpublished";
    const draftOnly = notPublic(statusBefore) && notPublic(parsed.data.status ?? statusBefore);
    const save = () => {
        const query = supabaseAdmin().from("blog_posts").update(updates).eq("id", id);
        return (draftOnly ? query.setHeader(DRAFT_ONLY, "1") : query).select("*").single();
    };
    let { data, error } = await save();
    if (error && "content_updated_at" in updates && /content_updated_at/.test(error.message)) {
        delete updates.content_updated_at;
        ({ data, error } = await save());
    }

    if (error) {
        const isDup = /duplicate key|unique/i.test(error.message);
        return NextResponse.json(
            { error: isDup ? "A post with this slug already exists" : error.message },
            { status: isDup ? 409 : 500 }
        );
    }

    if (!draftOnly) invalidateTag(BLOG_POSTS_TAG);

    const imageUrl = parsed.data.image_url;
    if (
        (typeof imageUrl === "string" && imageUrl.startsWith("http")) ||
        parsed.data.media_asset_id
    ) {
        await touchLastUsed({
            urls: typeof imageUrl === "string" && imageUrl.startsWith("http") ? [imageUrl] : [],
            assetIds: parsed.data.media_asset_id ? [parsed.data.media_asset_id] : [],
        }).catch(() => {});
    }

    if (data?.slug && (data.status === "published" || parsed.data.status === "unpublished")) {
        after(() => pingIndexNow(blogPostUrls(data.slug as string)));
    }

    return NextResponse.json({ ok: true, row: data });
}

export async function DELETE(_req: Request, { params }: RouteParams) {
    const denied = await requireAdmin("blogs-edit");
    if (denied) return denied;

    const { id } = await params;
    const admin = supabaseAdmin();
    const { error } = await admin.from("blog_posts").delete().eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    invalidateTag(BLOG_POSTS_TAG);
    return NextResponse.json({ ok: true });
}
