import Image from "next/image";
import { redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";
import { getAuthUser } from "@/lib/auth/user";
import { linkCustomerToAuthUser } from "@/lib/auth/customer-identity";
import { loadAccountResults, RESULTS_SHOWN, type AccountPerson, type AccountResult } from "@/lib/results/account-results";
import type { SizingPhotoSlot } from "@/lib/results/admin/sizing-photos";
import { supabaseAdmin } from "@/lib/supabase/server";

const VIEW_LABEL: Record<SizingPhotoSlot, string> = { front: "Front", side: "Side" };

const sgDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-SG", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Singapore" });

function ResultCard({ result, locale }: { result: AccountResult; locale: Locale }) {
  return (
    <li className="space-y-3 rounded-lg border p-4" data-result={result.id}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">{result.product}</p>
          <p className="text-xs text-muted-foreground">
            {[result.fit, sgDate(result.createdAt)].filter(Boolean).join(" · ")}
          </p>
        </div>
        <Badge variant="secondary" className="shrink-0">
          {result.status}
        </Badge>
      </div>
      {result.photos.length ? (
        <ul className="grid max-w-xs grid-cols-2 gap-2" aria-label="Sizing photos">
          {result.photos.map((photo) => (
            <li key={photo.view} className="space-y-1">
              <a
                href={photo.src}
                target="_blank"
                rel="noopener noreferrer"
                className="relative block aspect-[3/4] overflow-hidden rounded-md border bg-muted/30"
                aria-label={`Open the ${VIEW_LABEL[photo.view].toLowerCase()} photo full size`}
              >
                <Image src={photo.src} alt={`${VIEW_LABEL[photo.view]} sizing photo`} fill unoptimized sizes="10rem" className="object-cover" />
              </a>
              <p className="text-xs text-muted-foreground">{VIEW_LABEL[photo.view]}</p>
            </li>
          ))}
        </ul>
      ) : null}
      {result.hasStatusPage ? (
        <a
          href={withLocale(`/results/${encodeURIComponent(result.id)}`, locale)}
          className="inline-flex min-h-10 items-center text-sm font-medium underline underline-offset-4"
        >
          View status
        </a>
      ) : null}
    </li>
  );
}

function PersonResults({ person, locale }: { person: AccountPerson; locale: Locale }) {
  return (
    <section className="space-y-3" aria-label={person.heading}>
      <h2 className="text-lg font-semibold tracking-tight">{person.heading}</h2>
      <ul className="space-y-3">
        {person.results.map((result) => (
          <ResultCard key={result.id} result={result} locale={locale} />
        ))}
      </ul>
    </section>
  );
}

export default async function ResultsIndexPage({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
  const resultsHref = withLocale("/results", locale);

  const user = await getAuthUser();
  if (!user) {
    redirect(
      withLocale(`/account/login?next=${encodeURIComponent(resultsHref)}`, locale),
    );
  }

  const customer = await linkCustomerToAuthUser(user);
  const { people, olderNotShown } = await loadAccountResults(supabaseAdmin(), customer);

  return (
    <div className="w-full max-w-3xl space-y-8" data-typography-scope="app">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Results</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {people.length ? "Every customisation on your account, under who it is for." : "No results yet."}
        </p>
        {olderNotShown ? (
          <p className="mt-1 text-sm text-muted-foreground">Showing your latest {RESULTS_SHOWN} results.</p>
        ) : null}
      </div>
      {people.map((person) => (
        <PersonResults key={person.key} person={person} locale={locale} />
      ))}
    </div>
  );
}
