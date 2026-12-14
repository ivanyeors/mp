import type { SupabaseClient } from "@supabase/supabase-js";
import { renderOnlineResultHeld } from "@/lib/crm/telegram-updates";
import { isOnlineResultNoticeOn } from "@/lib/crm/telegram-updates-server";
import { getEmailTransport } from "@/lib/email";
import { loadEmailCopy } from "@/lib/email/copy-store";
import { RESULT_EMAIL_COPY, renderResultHeldEmail } from "@/lib/email/results";
import { getDefaultFromAddress } from "@/lib/email/transport";
import { loadResultServiceLines } from "@/lib/pricing/service-lines";
import { pairAuthorized } from "@/lib/results/paired-build";
import { sendTelegram } from "@/lib/telegram/notify";

const COLUMNS =
  "id, product_type, suggested_size, suggested_tier, suggested_length, measured_by_type, authorized_amount, currency, customer_email, access_token, coupon_code, paired_build_id, payment_intent_id";

type HeldRow = {
  id: string;
  product_type: string | null;
  suggested_size: string | null;
  suggested_tier: string | null;
  suggested_length: string | null;
  measured_by_type: string | null;
  authorized_amount: number | string | null;
  currency: string | null;
  customer_email: string | null;
  access_token: string | null;
  coupon_code: string | null;
  paired_build_id: string | null;
  payment_intent_id: string | null;
};

export function heldResultLabel(row: Pick<HeldRow, "product_type" | "suggested_size" | "suggested_tier" | "suggested_length">): string {
  return row.product_type === "bolster"
    ? `Length (suggested): ${row.suggested_length}`
    : `Size×tier (suggested): ${row.suggested_size} × ${row.suggested_tier}`;
}

export async function announceHoldAuthorised(
  admin: SupabaseClient,
  resultId: string,
  origin: string,
): Promise<void> {
  try {
    const { data } = await admin.from("mp_config_responses").select(COLUMNS).eq("id", resultId).maybeSingle();
    const row = data as HeldRow | null;
    if (!row?.payment_intent_id || !row.customer_email || row.authorized_amount == null) return;

    let companion: HeldRow | null = null;
    if (row.paired_build_id === row.id) {
      const { data: mates } = await admin
        .from("mp_config_responses")
        .select(COLUMNS)
        .eq("paired_build_id", row.id)
        .neq("id", row.id)
        .eq("payment_intent_id", row.payment_intent_id);
      companion = ((mates ?? []) as HeldRow[])[0] ?? null;
    }

    const currency = row.currency ?? "SGD";
    const label = heldResultLabel(row);
    const productType = row.product_type === "bolster" ? "bolster" : "pillow";
    const holdTotal = pairAuthorized(companion ? [row, companion] : [row]) ?? Number(row.authorized_amount);

    if (await isOnlineResultNoticeOn()) {
      const serviceLines = await loadResultServiceLines(admin, {
        measured_by_type: row.measured_by_type,
        product_type: productType,
        suggested_tier: productType === "pillow" ? row.suggested_tier : null,
      }).catch(() => []);
      await sendTelegram(
        renderOnlineResultHeld({
          label,
          email: row.customer_email,
          serviceLines,
          currency,
          total: Number(row.authorized_amount),
          cardTaken: true,
          paired:
            companion && companion.suggested_length && companion.authorized_amount != null
              ? {
                  length: companion.suggested_length,
                  total: Number(companion.authorized_amount),
                  platformUrl: `${origin}/settings/results/${companion.id}`,
                }
              : null,
          platformUrl: `${origin}/settings/results/${row.id}`,
          discount: row.coupon_code ? { code: row.coupon_code, amount: null, freeShipping: false } : null,
        }),
      );
    }

    if (row.access_token) {
      const copy = await loadEmailCopy(RESULT_EMAIL_COPY.held);
      await getEmailTransport().send({
        to: row.customer_email,
        from: getDefaultFromAddress(),
        ...renderResultHeldEmail(
          {
            origin,
            resultId: row.id,
            accessToken: row.access_token,
            productType,
            label: companion?.suggested_length ? `${label} + Mbolster ${companion.suggested_length}` : label,
            amount: holdTotal,
            currency,
          },
          copy,
        ),
      });
    }
  } catch (e) {
    console.error(`[results] card-authorised notice failed for ${resultId}`, e);
  }
}
