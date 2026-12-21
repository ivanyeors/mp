import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { requireAdminPage } from "@/lib/auth/admin";
import { hasPermission } from "@/lib/auth/permissions";
import { canEditTab, visibleTabs } from "@/lib/auth/page-tabs";
import { readShippingMethods } from "@/lib/shop/shipping-methods";
import { getLocations } from "@/lib/locations";
import { withLocale } from "@/lib/i18n/routing";
import { easyshipConfig } from "@/lib/shipping/easyship";
import { readEasyshipConfig } from "@/lib/easyship/store";
import { BOX_TYPES } from "@/lib/easyship/schema";
import { typeBoxes } from "@/lib/shipping/parcels";
import SettingsShippingPage from "./shipping-client";

export const runtime = "nodejs";

export default async function ShippingSettingsRoute({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
  const ctx = await requireAdminPage("shipping", locale);
  const seesCouriers = visibleTabs("shipping", ctx.permissions).some((t) => t.id === "couriers");

  const [rows, account, ownLocations] = await Promise.all([
    readShippingMethods(true, null).catch(() => null),
    seesCouriers ? readEasyshipConfig().catch(() => null) : null,
    getLocations({ type: "own" }),
  ]);
  const studios = ownLocations
    .filter((l) => l.address?.trim())
    .map((l) => ({ id: l.id, name: l.name }));
  const mapped = typeBoxes(account?.settings);
  const unboxed = account?.settings ? BOX_TYPES.filter((t) => !mapped[t]) : [];
  const environment = easyshipConfig()?.environment ?? null;
  const couriers = seesCouriers
    ? {
        environment,
        boxes: account?.settings?.boxes.length ?? null,
        unboxed,
        unreadable: account ? account.settingsError ?? null : "The courier settings could not be loaded",
        href: withLocale(`/settings/shipping/couriers${unboxed.length ? "?tab=boxes" : ""}`, locale),
        canEdit: canEditTab("shipping", "couriers", ctx.permissions),
      }
    : null;
  return (
    <SettingsShippingPage
      initialData={rows ? { ok: true, rows } : undefined}
      couriers={couriers}
      environment={environment}
      studios={studios}
      canEdit={hasPermission(ctx, "shipping-edit")}
    />
  );
}
