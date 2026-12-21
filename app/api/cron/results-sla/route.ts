import { NextResponse } from "next/server";
import { secretMatches } from "@/lib/auth/secret";
import { supabaseAdmin } from "@/lib/supabase/server";
import { transitionResult } from "@/lib/result-lifecycle";
import { releaseHold } from "@/lib/authorization-hold";
import { getStripe } from "@/lib/stripe/client";
import { getEmailTransport } from "@/lib/email";
import { getDefaultFromAddress } from "@/lib/email/transport";
import { renderHeldResultReminderEmail } from "@/lib/email/ops";
import { loadEmailCopy } from "@/lib/email/copy-store";
import {
  RESULT_EMAIL_COPY,
  renderBalanceDueReminderEmail,
  renderHoldExpiredEmail,
} from "@/lib/email/results";
import { getSiteSettings } from "@/lib/site-settings";
import { sendTelegram } from "@/lib/telegram/notify";
import { joinTelegram, telegramLink } from "@/lib/telegram/text";
import { needsCustomerFinish } from "@/lib/results/needs-customer-finish";
import { isCompanion } from "@/lib/results/paired-build";
import { cascadeEnding, loadEndingPlan, notifyCompanionRemoved } from "@/lib/results/pair-ending";
import {
  SLA_SETTING_KEYS,
  authExpiresAt,
  parseSlaSettings,
  planHeldTick,
} from "@/lib/sla-reminders";
import { runGaSync } from "@/lib/analytics/journey/ga-sync";
import { runGscIngestFromEnv } from "@/lib/seo-metrics/ingest-gsc";
import { runAdSpendIngestFromEnv } from "@/lib/analytics/ad-spend/ingest";
import { runUrlInspectionsFromEnv } from "@/lib/seo-metrics/inspect-urls";
import { runAhrefsDrFromEnv } from "@/lib/seo-metrics/ahrefs-dr";
import { runBingIngestFromEnv } from "@/lib/seo-metrics/ingest-bing";
import { runSiteAuditFromEnv } from "@/lib/seo-metrics/site-audit";
import { runPageSpeedFromEnv } from "@/lib/seo-metrics/pagespeed";
import { runReferralIngestFromEnv } from "@/lib/seo-metrics/ingest-referrals";
import { runConversionUploadFromEnv } from "@/lib/analytics/ad-conversions/upload";
import sitemap from "@/app/sitemap";
import { runPreOrderRestockNotices } from "@/lib/configurator/pre-order-restock";
import { syncGoogleReviews } from "@/lib/reviews/google-sync";
import { pollPlacesReviews } from "@/lib/reviews/places-poll";
import { runCrmTelegramUpdates } from "@/lib/crm/telegram-updates-server";
import { runAftercareMessages } from "@/lib/aftercare/job";
import { runDraftReminders } from "@/lib/draft-reminders/server";
import { runKeptSendingFromEnv } from "@/lib/email-campaigns/keep-sending-server";
import { freezeDueResults } from "@/lib/email-campaigns/store";
import { runPointsEarn, runPointsMilestones } from "@/lib/points/earn";
import { releaseStalePointReservations } from "@/lib/points/spend";
import { expireStaffOrderLinks } from "@/lib/staff-orders/expire";
import { expireCardRequests } from "@/lib/results/card-request-expire";
import { holdClockStart } from "@/lib/results/hold-clock";
import { runSocialInboxMaintenance } from "@/lib/social-inbox/status";
import { postUnansweredHandoffs, retryHandoffNotices, sweepStaleAiReplies } from "@/lib/support/chat";
import { postWeeklyAiSample } from "@/lib/support/chat-weekly-sample";
import { runSupportChatRetention } from "@/lib/support/chat-retention";
import { runChatTopicMonths } from "@/lib/support/chat-topic-months";
import { THEMES_TIME_NEEDED_MS, runChatThemeGrouping } from "@/lib/support/chat-themes";
import { runSizingPhotoMoves } from "@/lib/results/sizing-photo-drive";
import {
  parsePaymentReminderSettings,
  PAYMENT_REMINDER_SETTING_KEYS,
  planPaymentReminder,
  reminderStamp,
} from "@/lib/payment-reminders";
import { resultReminderState } from "@/lib/payment-reminders/targets";
import { runPaymentLinkReminders } from "@/lib/payment-reminders/links";
import { getPublicOrigin } from "@/lib/site-url";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

function authorizeCron(req: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    // ponytail: open in dev when CRON_SECRET unset; set CRON_SECRET in prod.
    return process.env.NODE_ENV !== "production";
  }
  return secretMatches(`Bearer ${secret}`, req.headers.get("authorization"));
}


async function sendOpsReminderEmail(opts: {
  to: string;
  resultId: string;
  platformUrl: string;
  customerEmail: string | null;
  heldAt: string;
}) {
  await getEmailTransport().send({
    to: opts.to,
    from: getDefaultFromAddress(),
    ...renderHeldResultReminderEmail(opts),
  });
}

async function sendCustomerExpiredEmail(opts: {
  to: string;
  resultId: string;
  accessToken: string | null;
  origin: string;
  productType: string | null;
  reason?: "unreviewed" | "unpaid";
}) {
  const copy = await loadEmailCopy(RESULT_EMAIL_COPY.hold_expired);
  await getEmailTransport().send({
    to: opts.to,
    from: getDefaultFromAddress(),
    ...renderHoldExpiredEmail(opts, copy),
  });
}

export async function GET(req: Request) {
  const startedAt = Date.now();
  if (!authorizeCron(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const origin = getPublicOrigin(req);
  const admin = supabaseAdmin();
  const stored = await getSiteSettings([
    ...SLA_SETTING_KEYS,
    ...PAYMENT_REMINDER_SETTING_KEYS,
  ]);
  const settings = parseSlaSettings(stored);
  const paymentReminders = parsePaymentReminderSettings(stored);
  const now = new Date();

  const { data: rows, error } = await admin
    .from("mp_config_responses")
    .select(
      "id, status, source, created_at, last_reminder_at, payment_intent_id, filling_template_id, customer_email, access_token, product_type, final_amount, currency, shipping_address, assigned_at, payment_reminder_last_at, payment_reminder_count, last_day_reminder_at, topup_paid_at, paired_build_id, authorized_amount, card_authorized_at",
    )
    .in("status", ["held", "assigned"]);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const summary = {
    scanned: rows?.length ?? 0,
    reminded: 0,
    paymentReminded: 0,
    expired: 0,
    paidAtHoldEnd: [] as string[],
    errors: [] as string[],
  };
  const intentStatus = new Map<string, Promise<string>>();
  const readIntentStatus = (intentId: string) => {
    if (!intentStatus.has(intentId)) {
      intentStatus.set(intentId, getStripe().paymentIntents.retrieve(intentId).then((pi) => pi.status));
    }
    return intentStatus.get(intentId)!;
  };

  const companionFinal = new Map<string, number>();
  const awaitingCompanion = new Set<string>();
  const anchorPaid = new Set<string>();
  for (const r of rows ?? []) {
    if (isCompanion(r) && r.status === "assigned" && r.final_amount != null) {
      companionFinal.set(r.paired_build_id as string, Number(r.final_amount));
    }
    if (isCompanion(r) && r.status === "held") awaitingCompanion.add(r.paired_build_id as string);
    if (r.topup_paid_at && r.paired_build_id === r.id) anchorPaid.add(r.id);
  }
  const endedThisRun = new Set<string>();

  for (const row of rows ?? []) {
    if (endedThisRun.has(row.id)) continue;
    const hasHold = Boolean(row.payment_intent_id);
    const assisted = row.source === "staff_assisted";
    const heldAt = new Date(holdClockStart(row.created_at, row.card_authorized_at));
    const lastReminderAt = row.last_reminder_at ? new Date(row.last_reminder_at) : null;

    if (row.status === "assigned") {
      if (hasHold && row.topup_paid_at) {
        continue;
      }
      if (isCompanion(row) && anchorPaid.has(row.paired_build_id as string)) {
        continue;
      }
      if (hasHold && now.getTime() >= authExpiresAt(heldAt).getTime()) {
        let holdStatus: string;
        try {
          holdStatus = await readIntentStatus(row.payment_intent_id as string);
        } catch (e) {
          summary.errors.push(
            `${row.id}: could not read the hold from Stripe (${e instanceof Error ? e.message : "failed"}), left as it is`,
          );
          continue;
        }
        if (holdStatus === "succeeded") {
          const pairId = row.paired_build_id as string | null;
          const moved = admin.from("mp_config_responses").update({ status: "accepted" });
          const { data: settled, error: settleErr } = await (pairId
            ? moved.eq("paired_build_id", pairId)
            : moved.eq("id", row.id)
          )
            .eq("status", "assigned")
            .is("order_id", null)
            .select("id");
          if (settleErr) {
            summary.errors.push(`${row.id}: paid at the hold's end but not moved to To do (${settleErr.message})`);
            continue;
          }
          for (const s of settled ?? []) endedThisRun.add(s.id as string);
          if (settled?.length) summary.paidAtHoldEnd.push(pairId ?? row.id);
          continue;
        }
        const life = transitionResult(
          {
            status: "assigned",
            filling_template_id: row.filling_template_id,
            payment_intent_id: row.payment_intent_id,
          },
          { action: "expire" },
        );
        if (!life.ok) {
          summary.errors.push(`${row.id}: ${life.error}`);
          continue;
        }

        const { data: expired, error: expireErr } = await admin
          .from("mp_config_responses")
          .update({ status: life.status })
          .eq("id", row.id)
          .eq("status", "assigned")
          .select("id");
        if (expireErr) {
          summary.errors.push(`${row.id}: ${expireErr.message}`);
          continue;
        }
        if (!expired?.length) {
          continue;
        }
        const pairPlan = await loadEndingPlan(admin, row);
        await cascadeEnding(admin, pairPlan, "expired");
        if (pairPlan.cascadeTo) endedThisRun.add(pairPlan.cascadeTo);

        if (life.releaseHold && pairPlan.releaseHold && row.payment_intent_id) {
          try {
            await releaseHold(row.payment_intent_id);
          } catch {}
        }

        if (row.customer_email && !isCompanion(row)) {
          try {
            await sendCustomerExpiredEmail({
              to: row.customer_email,
              resultId: row.id,
              accessToken: row.access_token,
              origin,
              productType: row.product_type,
              reason: "unpaid",
            });
          } catch (e) {
            summary.errors.push(
              `${row.id}: unpaid-expiry email ${e instanceof Error ? e.message : "failed"}`,
            );
          }
        }

        summary.expired += 1;
        continue;
      }

      if (isCompanion(row) || awaitingCompanion.has(row.id)) continue;
      const reminderState = resultReminderState(row);
      if (!reminderState || !row.customer_email) continue;
      const plan = planPaymentReminder(reminderState, paymentReminders, now);
      if (plan === "none") continue;
      try {
        const copy = await loadEmailCopy(RESULT_EMAIL_COPY.balance_due);
        await getEmailTransport().send({
          to: row.customer_email,
          from: getDefaultFromAddress(),
          ...renderBalanceDueReminderEmail(
            {
              origin,
              resultId: row.id,
              accessToken: row.access_token,
              productType: row.product_type,
              amount:
                row.final_amount != null
                  ? Number(row.final_amount) + (companionFinal.get(row.id) ?? 0)
                  : null,
              currency: row.currency ?? "SGD",
              needsFinish: needsCustomerFinish(row),
              lastDay: plan === "last_day",
              endsAt: reminderState.notAfter?.toISOString() ?? null,
            },
            copy,
          ),
        });
        const { error: markErr } = await admin
          .from("mp_config_responses")
          .update(reminderStamp(plan, reminderState.remindersSent, now))
          .eq("id", row.id);
        if (markErr) {
          summary.errors.push(
            `${row.id}: balance-due email sent but counter not advanced (${markErr.message}) — it will re-send`,
          );
        } else {
          summary.paymentReminded += 1;
        }
      } catch (e) {
        summary.errors.push(
          `${row.id}: balance-due email ${e instanceof Error ? e.message : "failed"}`,
        );
      }
      continue;
    }

    if (!hasHold && !assisted) continue;

    const action = planHeldTick(
      { id: row.id, heldAt, lastReminderAt },
      settings,
      now,
      hasHold,
    );

    if (action === "none") continue;

    if (action === "expire") {
      const life = transitionResult(
        {
          status: "held",
          filling_template_id: row.filling_template_id,
          payment_intent_id: row.payment_intent_id,
        },
        { action: "expire" },
      );
      if (!life.ok) {
        summary.errors.push(`${row.id}: ${life.error}`);
        continue;
      }

      const pairPlan = await loadEndingPlan(admin, row);
      if (life.releaseHold && pairPlan.releaseHold && row.payment_intent_id) {
        try {
          await releaseHold(row.payment_intent_id);
        } catch (e) {
          summary.errors.push(
            `${row.id}: release ${e instanceof Error ? e.message : "failed"}`,
          );
          continue;
        }
      }

      const { error: updateErr } = await admin
        .from("mp_config_responses")
        .update({ status: life.status })
        .eq("id", row.id)
        .eq("status", "held");

      if (updateErr) {
        summary.errors.push(`${row.id}: ${updateErr.message}`);
        continue;
      }
      await cascadeEnding(admin, pairPlan, "expired");
      if (pairPlan.cascadeTo) endedThisRun.add(pairPlan.cascadeTo);

      if (isCompanion(row) && !pairPlan.releaseHold) {
        const sent = await notifyCompanionRemoved(admin, {
          companion: row,
          partner: pairPlan.partner,
          origin,
        });
        if (sent === "failed") summary.errors.push(`${row.id}: paired removal email failed`);
      } else if (row.customer_email) {
        try {
          await sendCustomerExpiredEmail({
            to: row.customer_email,
            resultId: row.id,
            accessToken: row.access_token,
            origin,
            productType: row.product_type,
          });
        } catch (e) {
          summary.errors.push(
            `${row.id}: customer email ${e instanceof Error ? e.message : "failed"}`,
          );
        }
      }

      summary.expired += 1;
      continue;
    }

    const platformUrl = `${origin}/settings/results/${row.id}`;
    if (settings.remindTelegram) {
      const tg = await sendTelegram(
        joinTelegram([
          "⏰ Reminder: held Result still needs review",
          `Customer: ${row.customer_email ?? "—"}`,
          `Held since: ${heldAt.toISOString()}`,
          "",
          telegramLink("🔗 Open Result", platformUrl),
        ]),
      );
      if (tg === "failed") summary.errors.push(`${row.id}: telegram failed`);
    }

    if (settings.remindEmail && settings.opsEmail) {
      try {
        await sendOpsReminderEmail({
          to: settings.opsEmail,
          resultId: row.id,
          platformUrl,
          customerEmail: row.customer_email,
          heldAt: heldAt.toISOString(),
        });
      } catch (e) {
        summary.errors.push(
          `${row.id}: ops email ${e instanceof Error ? e.message : "failed"}`,
        );
      }
    }

    await admin
      .from("mp_config_responses")
      .update({ last_reminder_at: now.toISOString() })
      .eq("id", row.id);

    summary.reminded += 1;
  }

  let sizingPhotos: Awaited<ReturnType<typeof runSizingPhotoMoves>> | { ok: false; error: string };
  try {
    sizingPhotos = await runSizingPhotoMoves(admin, now);
  } catch (e) {
    sizingPhotos = { ok: false, error: e instanceof Error ? e.message : "sizing photo moves failed" };
  }

  let gaSync: Awaited<ReturnType<typeof runGaSync>> | { ok: false; error: string };
  try {
    gaSync = await runGaSync(admin);
  } catch (e) {
    gaSync = { ok: false, error: e instanceof Error ? e.message : "ga sync failed" };
  }

  let adConversions: Awaited<ReturnType<typeof runConversionUploadFromEnv>> | { ok: false; error: string };
  try {
    adConversions = await runConversionUploadFromEnv(admin, now);
  } catch (e) {
    adConversions = { ok: false, error: e instanceof Error ? e.message : "conversion upload failed" };
    console.error("results-sla: Google Ads conversion upload failed:", adConversions.error);
  }

  let gscIngest: Awaited<ReturnType<typeof runGscIngestFromEnv>> | { ok: false; error: string };
  try {
    gscIngest = await runGscIngestFromEnv(admin);
  } catch (e) {
    gscIngest = { ok: false, error: e instanceof Error ? e.message : "gsc ingest failed" };
    console.error("results-sla: Search Console import failed:", gscIngest.error);
  }

  let adSpendIngest: Awaited<ReturnType<typeof runAdSpendIngestFromEnv>> | { ok: false; error: string };
  try {
    adSpendIngest = await runAdSpendIngestFromEnv(admin, now);
  } catch (e) {
    adSpendIngest = { ok: false, error: e instanceof Error ? e.message : "ad spend ingest failed" };
  }
  if (!adSpendIngest.ok) console.error("results-sla: Google Ads spend import failed:", adSpendIngest.error);

  let preOrderRestock:
    | Awaited<ReturnType<typeof runPreOrderRestockNotices>>
    | { ok: false; error: string };
  try {
    preOrderRestock = await runPreOrderRestockNotices(admin, { origin });
  } catch (e) {
    preOrderRestock = {
      ok: false,
      error: e instanceof Error ? e.message : "pre-order restock failed",
    };
  }

  let googleReviews: Awaited<ReturnType<typeof syncGoogleReviews>> | { ok: false; error: string };
  try {
    googleReviews = await syncGoogleReviews({ maxCards: 3 });
  } catch (e) {
    googleReviews = { ok: false, error: e instanceof Error ? e.message : "google reviews sync failed" };
  }

  let placesReviews: Awaited<ReturnType<typeof pollPlacesReviews>> | { ok: false; error: string };
  try {
    placesReviews = await pollPlacesReviews({ maxCards: 5 });
  } catch (e) {
    placesReviews = { ok: false, error: e instanceof Error ? e.message : "google places reviews poll failed" };
  }

  let aftercare: Awaited<ReturnType<typeof runAftercareMessages>> | { ok: false; error: string };
  try {
    aftercare = await runAftercareMessages(admin, { origin, now });
  } catch (e) {
    aftercare = { ok: false, error: e instanceof Error ? e.message : "aftercare messages failed" };
  }

  let draftReminders: Awaited<ReturnType<typeof runDraftReminders>> | { ok: false; error: string };
  try {
    draftReminders = await runDraftReminders(admin, { origin, now });
  } catch (e) {
    draftReminders = { ok: false, error: e instanceof Error ? e.message : "draft reminders failed" };
  }

  let keptSending: Awaited<ReturnType<typeof runKeptSendingFromEnv>> | { ok: false; error: string };
  try {
    keptSending = await runKeptSendingFromEnv(now);
  } catch (e) {
    keptSending = { ok: false, error: e instanceof Error ? e.message : "kept sending failed" };
  }

  let campaignFinalResults: { ok: true; written: number } | { ok: false; error: string };
  try {
    campaignFinalResults = { ok: true, written: await freezeDueResults(admin) };
  } catch (e) {
    campaignFinalResults = { ok: false, error: e instanceof Error ? e.message : "final results failed" };
  }

  const points = await runPointsEarn(admin, now);

  const pointsMilestones = await runPointsMilestones(admin, now);

  const pointsReservations = await releaseStalePointReservations(admin, now);

  let paymentLinkReminders: Awaited<ReturnType<typeof runPaymentLinkReminders>>;
  try {
    paymentLinkReminders = await runPaymentLinkReminders(admin, { origin, now, settings: paymentReminders });
  } catch (e) {
    paymentLinkReminders = { ok: false, error: e instanceof Error ? e.message : "payment link reminders failed" };
  }

  const staffOrderLinks = await expireStaffOrderLinks(admin, now);
  const cardRequests = await expireCardRequests(admin, now);

  let crmTelegram: Awaited<ReturnType<typeof runCrmTelegramUpdates>> | { ok: false; error: string };
  try {
    crmTelegram = await runCrmTelegramUpdates(admin, { origin, now });
  } catch (e) {
    crmTelegram = { ok: false, error: e instanceof Error ? e.message : "crm telegram updates failed" };
  }

  let socialInbox: Awaited<ReturnType<typeof runSocialInboxMaintenance>> | { ok: false; error: string };
  try {
    socialInbox = await runSocialInboxMaintenance();
  } catch (e) {
    socialInbox = { ok: false, error: e instanceof Error ? e.message : "social inbox maintenance failed" };
  }

  let chatAiSweep: Awaited<ReturnType<typeof sweepStaleAiReplies>> | { ok: false; error: string };
  try {
    chatAiSweep = await sweepStaleAiReplies(now);
  } catch (e) {
    chatAiSweep = { ok: false, error: e instanceof Error ? e.message : "chat AI sweep failed" };
  }

  let chatHandoffNotices: Awaited<ReturnType<typeof retryHandoffNotices>> | { ok: false; error: string };
  try {
    chatHandoffNotices = await retryHandoffNotices();
  } catch (e) {
    chatHandoffNotices = { ok: false, error: e instanceof Error ? e.message : "chat Handoff notices failed" };
  }

  let chatHandoffsWaiting: Awaited<ReturnType<typeof postUnansweredHandoffs>> | { ok: false; error: string };
  try {
    chatHandoffsWaiting = await postUnansweredHandoffs(now);
  } catch (e) {
    chatHandoffsWaiting = { ok: false, error: e instanceof Error ? e.message : "chat Handoff list failed" };
  }

  let supportChatTopics: Awaited<ReturnType<typeof runChatTopicMonths>>;
  try {
    supportChatTopics = await runChatTopicMonths(admin, now);
  } catch (e) {
    supportChatTopics = { error: e instanceof Error ? e.message : "website chat topic figures failed" };
  }
  if ("error" in supportChatTopics) {
    console.error("results-sla: website chat topic figures failed:", supportChatTopics.error);
  }

  let chatWeeklySample: Awaited<ReturnType<typeof postWeeklyAiSample>> | { ok: false; error: string };
  try {
    chatWeeklySample = await postWeeklyAiSample(now);
  } catch (e) {
    chatWeeklySample = { ok: false, error: e instanceof Error ? e.message : "chat weekly AI sample failed" };
  }

  let supportChatRetention: Awaited<ReturnType<typeof runSupportChatRetention>>;
  try {
    supportChatRetention = await runSupportChatRetention(admin, now);
  } catch (e) {
    supportChatRetention = { error: e instanceof Error ? e.message : "website chat retention failed", deleted: 0 };
  }
  if ("error" in supportChatRetention) {
    console.error("results-sla: website chat retention failed:", supportChatRetention.error);
  }

  let sitemapEntries: Awaited<ReturnType<typeof sitemap>> = [];
  let urlInspections: Awaited<ReturnType<typeof runUrlInspectionsFromEnv>> | { ok: false; error: string };
  try {
    sitemapEntries = await sitemap();
    urlInspections = await runUrlInspectionsFromEnv(admin, sitemapEntries.map((entry) => entry.url));
  } catch (e) {
    urlInspections = { ok: false, error: e instanceof Error ? e.message : "url inspections failed" };
  }
  if ("error" in urlInspections && urlInspections.error) {
    console.error("results-sla: Search Console page inspection failed:", urlInspections.error);
  }

  const nowIso = now.toISOString();
  const freeSeoSource = async <T extends { ok: boolean }>(
    name: string,
    run: () => Promise<T>,
  ): Promise<T | { ok: false; error: string }> => {
    try {
      const result = await run();
      if (!result.ok) console.error(`results-sla: ${name} failed:`, result);
      return result;
    } catch (e) {
      const error = e instanceof Error ? e.message : `${name} failed`;
      console.error(`results-sla: ${name} failed:`, error);
      return { ok: false, error };
    }
  };
  const ahrefsDr = await freeSeoSource("Ahrefs Domain Rating", () => runAhrefsDrFromEnv(admin, nowIso));
  const bingWebmaster = await freeSeoSource("Bing Webmaster import", () => runBingIngestFromEnv(admin, nowIso));
  const pageSpeed = await freeSeoSource("PageSpeed", () => runPageSpeedFromEnv(admin, nowIso));
  const siteAudit = await freeSeoSource("site audit", () => runSiteAuditFromEnv(admin, sitemapEntries, nowIso));
  const referralLinks = await freeSeoSource("referral links", () => runReferralIngestFromEnv(admin, nowIso));

  let supportChatThemes: Awaited<ReturnType<typeof runChatThemeGrouping>>;
  if (maxDuration * 1000 - (Date.now() - startedAt) < THEMES_TIME_NEEDED_MS) {
    supportChatThemes = { skipped: "no_time_left" };
  } else {
    try {
      supportChatThemes = await runChatThemeGrouping(admin, now);
    } catch (e) {
      supportChatThemes = { error: e instanceof Error ? e.message : "website chat themes failed" };
    }
  }
  if ("error" in supportChatThemes) {
    console.error("results-sla: website chat themes failed:", supportChatThemes.error);
  }

  return NextResponse.json({
    ok: true,
    ...summary,
    settings,
    gaSync,
    gscIngest,
    adSpendIngest,
    urlInspections,
    ahrefsDr,
    bingWebmaster,
    pageSpeed,
    siteAudit,
    referralLinks,
    preOrderRestock,
    googleReviews,
    placesReviews,
    aftercare,
    draftReminders,
    keptSending,
    campaignFinalResults,
    points,
    pointsMilestones,
    pointsReservations,
    paymentLinkReminders,
    staffOrderLinks,
    cardRequests,
    crmTelegram,
    socialInbox,
    chatAiSweep,
    chatHandoffNotices,
    chatHandoffsWaiting,
    chatWeeklySample,
    supportChatRetention,
    supportChatTopics,
    supportChatThemes,
    sizingPhotos,
    adConversions,
  });
}

export async function POST(req: Request) {
  return GET(req);
}
