import { redirect } from "next/navigation";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";
import { getAuthUser } from "@/lib/auth/user";
import { linkCustomerToAuthUser } from "@/lib/auth/customer-identity";
import { supabaseAdmin } from "@/lib/supabase/server";
import { readProfileAftercare } from "@/lib/aftercare/preferences";
import { AccountSecurity } from "@/components/auth/account-security";
import { PointsCard, PointsComingSoonCard } from "@/components/account/points-card";
import { OwnFittingsCard } from "@/components/account/fittings-card";
import { OwnPillowCard } from "@/components/account/pillow-card";
import { listOwnFittings } from "@/lib/fitting-import/records";
import type { FittingAnswersView } from "@/lib/fitting-import/view";
import { loadOwnPillows } from "@/lib/customer-pillow/own";
import { loadCustomerUnits } from "@/lib/sleepers/load";
import { profileCards } from "@/lib/sleepers/profile";
import { unnamedSummary } from "@/lib/sleepers/units";
import { UnnamedUnitsNote } from "@/components/account/unnamed-units-note";
import { isPartnerCustomer, readMilestoneStanding, readPendingOrders, readPointsBalance, readPointsSettings } from "@/lib/points/server";
import { profilePointsView } from "@/lib/points/settings";
import { AftercarePreferences } from "./aftercare-preferences";
import { readMarketingEmailState } from "@/lib/marketing-consent/consent";
import { MarketingEmailPreference } from "./marketing-email-preference";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";

function initialsFrom(name: string, email: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0]!}${parts[1]![0]!}`.toUpperCase();
  }
  if (parts.length === 1 && parts[0]!.length > 0 && parts[0] !== email) {
    return parts[0]!.slice(0, 2).toUpperCase();
  }
  return (email.slice(0, 2) || "?").toUpperCase();
}

async function readOwnPoints(admin: ReturnType<typeof supabaseAdmin>, customerId: string) {
  try {
    const settings = await readPointsSettings(admin);
    const view = profilePointsView(settings);
    if (view === "off" || (await isPartnerCustomer(admin, customerId))) return null;
    if (view === "soon") return { view, earnPerDollar: settings.earnPerDollar, milestones: settings.milestones } as const;
    const [balance, pending, standing] = await Promise.all([
      readPointsBalance(admin, customerId),
      readPendingOrders(admin, customerId),
      settings.milestones.length ? readMilestoneStanding(admin, customerId).catch(() => null) : null,
    ]);
    const milestones = standing ? { ladder: settings.milestones, earned: standing.earned } : null;
    return { view, balance, pending, milestones } as const;
  } catch {
    return null;
  }
}

async function readOwnPillows(
  admin: ReturnType<typeof supabaseAdmin>,
  customerId: string,
  fittings: FittingAnswersView[] | null,
) {
  try {
    const [people, named] = await Promise.all([
      loadOwnPillows(admin, customerId, fittings ?? []),
      loadCustomerUnits(admin, customerId),
    ]);
    return { cards: profileCards(people, named.units, named.orders), unnamed: unnamedSummary(named.units, named.orders) };
  } catch {
    return null;
  }
}

export default async function AccountProfilePage({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;

  const user = await getAuthUser();
  if (!user) redirect(withLocale("/account/login", locale));

  const customer = await linkCustomerToAuthUser(user);
  const email = customer.email || user.email || "";
  const displayName =
    [customer.first_name, customer.last_name].filter(Boolean).join(" ") || email;
  const phone = customer.phone?.trim() || null;
  const googleLinked = (user.identities ?? []).some((i) => i.provider === "google");
  const initials = initialsFrom(displayName, email);
  const admin = supabaseAdmin();
  const ownFittings = listOwnFittings(customer.id).catch(() => null);
  const [aftercare, marketingEmail, points, fittings, pillows] = await Promise.all([
    readProfileAftercare(admin, customer.id).catch(() => null),
    readMarketingEmailState(admin, customer.id).catch(() => null),
    readOwnPoints(admin, customer.id),
    ownFittings,
    ownFittings.then((f) => readOwnPillows(admin, customer.id, f)),
  ]);

  return (
    <div className="w-full max-w-3xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Profile</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Manage how you sign in to your account.
        </p>
      </div>

      <div className="flex items-center gap-4 rounded-lg border p-5 sm:p-6">
        <Avatar className="size-14 shrink-0">
          <AvatarFallback className="text-base font-medium">{initials}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 space-y-0.5">
          <p className="truncate font-medium leading-snug">{displayName}</p>
          {email && displayName !== email ? (
            <p className="truncate text-sm text-muted-foreground">{email}</p>
          ) : null}
          {phone ? (
            <p className="truncate text-sm text-muted-foreground">{phone}</p>
          ) : null}
        </div>
      </div>

      {points?.view === "live" ? (
        <PointsCard
          balance={points.balance}
          pending={points.pending}
          milestones={points.milestones}
          termsHref={withLocale("/points", locale)}
          shopHref={withLocale("/shop", locale)}
        />
      ) : points?.view === "soon" ? (
        <PointsComingSoonCard
          earnPerDollar={points.earnPerDollar}
          milestones={points.milestones}
          termsHref={withLocale("/points", locale)}
        />
      ) : null}

      {pillows?.unnamed ? (
        <UnnamedUnitsNote
          pillows={pillows.unnamed.pillows}
          bolsters={pillows.unnamed.bolsters}
          href={withLocale(`/account/orders/${encodeURIComponent(pillows.unnamed.firstOrderNumber)}`, locale)}
        />
      ) : null}

      {pillows?.cards.map((card) => (
        <OwnPillowCard key={card.key} pillow={card.pillow} name={card.name} bolsters={card.bolsters} />
      ))}

      {fittings?.length ? <OwnFittingsCard fittings={fittings} /> : null}

      <AccountSecurity googleLinked={googleLinked} />

      {aftercare ? (
        <AftercarePreferences
          email={aftercare.email}
          whatsapp={aftercare.whatsapp}
          phone={aftercare.phone}
        />
      ) : null}

      {marketingEmail ? <MarketingEmailPreference state={marketingEmail} /> : null}

      <Separator />

      <div className="space-y-3">
        <h2 className="text-sm font-medium">Session</h2>
        <p className="text-sm text-muted-foreground">
          Sign out to end this session on this device.
        </p>
        <form
          action={`/auth/signout?next=${encodeURIComponent(withLocale("/", locale))}`}
          method="post"
        >
          <Button type="submit" variant="outline" className="w-full sm:w-auto">
            Sign out
          </Button>
        </form>
      </div>
    </div>
  );
}
