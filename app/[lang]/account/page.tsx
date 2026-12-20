import { redirect } from "next/navigation";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";
import { getAuthUser } from "@/lib/auth/user";
import { linkCustomerToAuthUser } from "@/lib/auth/customer-identity";
import { supabaseAdmin } from "@/lib/supabase/server";
import { homeReaders, loadAccountHome, tileRead } from "@/lib/account-home/load";
import { loadCareHome } from "@/lib/account-home/care-load";
import { AccountHome } from "@/components/account/home/account-home";
import { careCalendarSlot, washDaySlot } from "@/components/account/home/care-calendar";
import { pillowYearSlot } from "@/components/account/home/pillow-year";
import { pointsMonthLineSlot } from "@/components/account/home/points-month-line";
import { upNextSlot } from "@/components/account/home/up-next";
import { personWashes } from "@/lib/account-home/pillow-year";
import { withHeldPillows } from "@/lib/account-home/showing";
import { loadPillowYearHome } from "./pillow-year-home";
import { loadHomeReviews } from "@/lib/account-home/reviews";
import { yourReviewsSlot } from "@/components/account/home/your-reviews";
import { loadSleepHome } from "./sleep-home";
import { sleepLogSlot } from "@/components/account/home/sleep-log";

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

export default async function AccountHomePage({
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
  const name = [customer.first_name, customer.last_name].filter(Boolean).join(" ") || email;
  const phone = customer.phone?.trim() || null;
  const googleLinked = (user.identities ?? []).some((i) => i.provider === "google");
  const now = new Date();
  const admin = supabaseAdmin();
  const careRead = tileRead("care", () => loadCareHome(admin, customer.id, now));
  const yearRead = tileRead("pillow year", () => loadPillowYearHome(admin, customer.id, now));
  const reviewsRead = tileRead("reviews", () => loadHomeReviews(admin, customer.id));
  const sleepRead = tileRead("sleep", () => loadSleepHome(admin, customer.id, now));
  const data = withHeldPillows(
    await loadAccountHome(homeReaders({ admin, customer: { id: customer.id, email }, googleLinked, now })),
    await yearRead,
  );

  return (
    <AccountHome
      data={data}
      customer={{
        firstName: customer.first_name?.trim() || null,
        name,
        initials: initialsFrom(name, email),
        contact: [email, phone].filter(Boolean).join(" · "),
      }}
      locale={locale}
      now={now}
      pillowDue={personWashes(await yearRead, data)}

      upNext={upNextSlot(await yearRead, data, locale)}

      pointsMonthLine={pointsMonthLineSlot(await yearRead, data)}

      sleepLog={sleepLogSlot(await sleepRead, data, locale)}

      pillowYear={pillowYearSlot(await yearRead, data, locale)}

      careCalendar={careCalendarSlot(await careRead, data.pillows, locale)}

      yourReviews={yourReviewsSlot(await reviewsRead, data.pillows, locale)}

      washDay={washDaySlot(await careRead, data.pillows)}
    />
  );
}
