import { redirect } from "next/navigation";
import { localeSegment } from "@/lib/i18n/locales";

export const dynamic = "force-dynamic";

export default async function EasyshipAdminRedirect({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  redirect(`/${localeSegment(lang)}/settings/shipping/couriers`);
}
