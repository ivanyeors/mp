import { redirect } from "next/navigation";
import { localeSegment } from "@/lib/i18n/locales";

export default async function CategoriesRedirect({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  redirect(`/${localeSegment(lang)}/settings/products`);
}
