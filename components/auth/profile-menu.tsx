"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserRound } from "lucide-react";
import { watchSession } from "@/lib/supabase/session-watch";
import { Button } from "@/components/ui/button";
import { getLocaleOrDefault, withLocale } from "@/lib/i18n/routing";

export function ProfileMenu() {
  const locale = getLocaleOrDefault(usePathname() ?? "/");
  const [signedIn, setSignedIn] = useState(false);

  useEffect(
    () =>
      watchSession((supabase) => {
        supabase.auth.getUser().then(({ data }) => setSignedIn(Boolean(data.user)));
        const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
          setSignedIn(Boolean(session?.user));
        });
        return () => sub.subscription.unsubscribe();
      }),
    [],
  );

  if (!signedIn) return null;

  return (
    <Button asChild variant="outline" size="icon" className="h-8 w-8 rounded-full">
      <Link href={withLocale("/account", locale)} aria-label="Account">
        <UserRound className="h-[1.2rem] w-[1.2rem]" />
      </Link>
    </Button>
  );
}
