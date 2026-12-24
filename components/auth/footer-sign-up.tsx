"use client";

import { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { authErrorMessage } from "@/lib/auth/error-message";
import { signInCallbackUrl } from "@/lib/auth/sign-in-intent";
import type { Locale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";
import { getClientAuthOrigin } from "@/lib/site-url";
import { watchSession } from "@/lib/supabase/session-watch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const loadClient = () => import("@/lib/supabase/browser");

export function FooterSignUp({ locale, returnTo }: { locale: Locale; returnTo: string }) {
  const fieldId = useId();
  const router = useRouter();
  const [signedIn, setSignedIn] = useState(false);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(
    () =>
      watchSession((supabase) => {
        let live = true;
        supabase.auth
          .getSession()
          .then(({ data }) => {
            if (live) setSignedIn(Boolean(data.session));
          })
          .catch(() => undefined);
        return () => {
          live = false;
        };
      }),
    [],
  );

  if (signedIn) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const address = email.trim();
    if (!address) return;
    setError(null);
    setLoading(true);
    const intent = { audience: "customer" as const, next: returnTo, locale, consent: "newsletter" as const };
    const loaded = await loadClient().catch(() => null);
    const { error } = loaded
      ? await loaded.createSupabaseBrowserClient().auth.signInWithOtp({
          email: address,
          options: { emailRedirectTo: signInCallbackUrl(getClientAuthOrigin(), intent) },
        })
      : { error: {} };
    if (error) {
      setLoading(false);
      setError(authErrorMessage(error));
      return;
    }
    const q = new URLSearchParams({ as: "customer", sent: "1", consent: "newsletter", email: address, next: returnTo });
    router.push(`${withLocale("/account/login", locale)}?${q.toString()}`);
  };

  return (
    <form onSubmit={submit} className="space-y-2" aria-describedby={`${fieldId}-hint`}>
      <label htmlFor={fieldId} className="block text-base font-semibold">
        Get our emails
      </label>
      <p id={`${fieldId}-hint`} className="text-sm text-muted-foreground">
        Important updates, event invites and offers. No spam, unsubscribe anytime. We&apos;ll email you a link to
        confirm.
      </p>
      <div className="flex gap-2">
        <Input
          id={fieldId}
          type="email"
          required
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onFocus={() => void loadClient().catch(() => undefined)}
          disabled={loading}
          className="h-11 min-w-0 flex-1 bg-background"
        />
        <Button type="submit" className="h-11 shrink-0" disabled={loading || !email.trim()}>
          {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
          Sign up
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </form>
  );
}
