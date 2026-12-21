import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { redirect } from "next/navigation";
import { requireAdminPage } from "@/lib/auth/admin";
import { hasPermission } from "@/lib/auth/permissions";
import { withLocale } from "@/lib/i18n/routing";
import { getAdminBlogPostById } from "@/lib/blogs";
import BlogEditorPage from "./blog-editor-client";

export const runtime = "nodejs";

export default async function BlogEditorRoute({
  params,
}: {
  params: Promise<{ lang: string; id: string }>;
}) {
  const { lang, id } = await params;
  const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
  const ctx = await requireAdminPage("blogs", locale);
  const canEdit = hasPermission(ctx, "blogs-edit");

  if (id === "new") {
    if (!canEdit) redirect(withLocale("/settings/blogs", locale));
    return <BlogEditorPage canEdit />;
  }

  const { row } = await getAdminBlogPostById(id);
  if (!row) return <BlogEditorPage canEdit={canEdit} />;
  return <BlogEditorPage initialData={{ ok: true, row }} canEdit={canEdit} />;
}
