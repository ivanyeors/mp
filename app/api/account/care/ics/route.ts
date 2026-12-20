import { careCalendarIcs } from "@/lib/account-home/care-ics";
import { sgDate } from "@/lib/analytics/sg-calendar";
import { NO_CARE_POINTS } from "@/lib/care/schedule";
import { loadCareState } from "@/lib/care/server";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";
import { getCurrentCustomerId } from "@/lib/shop/customer-addresses";
import { getPublicOrigin } from "@/lib/site-url";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET(req: Request) {
  const customerId = await getCurrentCustomerId();
  if (!customerId) return new Response("Sign in to add your wash days to a calendar.", { status: 401, headers: NO_STORE });

  const now = new Date();
  let ics: string | null;
  try {
    const state = await loadCareState(supabaseAdmin(), customerId, sgDate(now));
    ics = careCalendarIcs(
      { ...state, amounts: NO_CARE_POINTS },
      { customerId, accountUrl: `${getPublicOrigin(req)}${withLocale("/account", DEFAULT_LOCALE)}`, now },
    );
  } catch (e) {
    console.error("[care] calendar file failed", e instanceof Error ? e.message : e);
    return new Response("Could not make the calendar file. Please try again.", { status: 500, headers: NO_STORE });
  }

  if (ics === null) {
    return new Response("No wash dates yet. They start when a pillow arrives.", { status: 404, headers: NO_STORE });
  }
  return new Response(ics, {
    headers: {
      ...NO_STORE,
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="mpillow-wash-days.ics"',
    },
  });
}
