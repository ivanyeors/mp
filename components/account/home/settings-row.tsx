import type { ReactNode } from "react";
import { LogOut } from "lucide-react";
import { AftercarePreferences } from "@/app/[lang]/account/aftercare-preferences";
import { MarketingEmailPreference } from "@/app/[lang]/account/marketing-email-preference";
import { AccountSecurity } from "@/components/auth/account-security";
import { Button } from "@/components/ui/button";
import type { HomeSettings } from "@/lib/account-home/tiles";
import { cn } from "@/lib/utils";
import { TileLink } from "./tile";

function SignOut({ action, className }: { action: string; className?: string }) {
  return (
    <form action={action} method="post" className={className}>
      <Button type="submit" variant="outline" className="w-full rounded-full lg:w-auto">
        <LogOut aria-hidden="true" />
        Sign out
      </Button>
    </form>
  );
}

function SettingsCell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="text-sm font-medium">{title}</h3>
      <div className="space-y-2 rounded-lg border p-5 text-sm sm:p-6">{children}</div>
    </section>
  );
}

function namesLine(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export function SettingsRow({
  settings,
  contact,
  names,
  washDay,
  links,
}: {
  settings: HomeSettings | null;
  contact: string;
  names: { names: string[]; manage: string | null } | null;
  washDay?: ReactNode;
  links: { addresses: string; signOut: string };
}) {
  return (
    <>
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 id="home-settings-title" className="text-lg font-semibold tracking-tight">
            Settings
          </h2>
          {contact ? <p className="truncate text-sm text-muted-foreground">{contact}</p> : null}
        </div>
        <SignOut action={links.signOut} className="max-lg:hidden" />
      </div>
      <div className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {settings ? <AccountSecurity googleLinked={settings.googleLinked} /> : null}
        {settings?.aftercare ? (
          <AftercarePreferences email={settings.aftercare.email} whatsapp={settings.aftercare.whatsapp} phone={settings.aftercare.phone} />
        ) : null}
        {settings?.marketing ? <MarketingEmailPreference state={settings.marketing} /> : null}
        {names ? (
          <SettingsCell title="Who your pillows are for">
            <p className={cn(!names.names.length && "text-muted-foreground")}>
              {names.names.length ? namesLine(["You", ...names.names]) : "Only you so far."}
            </p>
            {names.manage ? (
              <TileLink href={names.manage}>{names.names.length ? "Change names" : "Add a name"}</TileLink>
            ) : null}
          </SettingsCell>
        ) : null}
        <SettingsCell title="Addresses">
          <p className="text-muted-foreground">Where we deliver your orders.</p>
          <TileLink href={links.addresses}>Manage addresses</TileLink>
        </SettingsCell>
        <div className="empty:hidden">{washDay}</div>
      </div>
      <SignOut action={links.signOut} className="mt-6 lg:hidden" />
    </>
  );
}
