import { NextResponse } from "next/server";
import { getEmailTransport } from "@/lib/email";
import { sendTelegram, type TelegramStatus } from "@/lib/telegram/notify";
import { renderOnlineResultHeld } from "@/lib/crm/telegram-updates";
import { isOnlineResultNoticeOn } from "@/lib/crm/telegram-updates-server";
import { getDefaultFromAddress } from "@/lib/email/transport";
import { loadEmailCopy } from "@/lib/email/copy-store";
import { RESULT_EMAIL_COPY, renderResultHeldEmail } from "@/lib/email/results";
import { cardRequestPath } from "@/lib/results/awaiting-card";
import { HoldSchema, submitResult } from "./submit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function sendHeldEmail(opts: {
  to: string;
  resultId: string;
  accessToken: string;
  origin: string;
  productType: "pillow" | "bolster";
  label: string;
  amount: number | null;
  currency: string;
}) {
  try {
    const copy = await loadEmailCopy(RESULT_EMAIL_COPY.held);
    await getEmailTransport().send({
      to: opts.to,
      from: getDefaultFromAddress(),
      ...renderResultHeldEmail(opts, copy),
    });
    return "sent" as const;
  } catch (e) {
    console.error("Result held email failed", e);
    return "failed" as const;
  }
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = HoldSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const input = parsed.data;
  const submitted = await submitResult(req, input, "hold");
  if (submitted instanceof Response) return submitted;
  const {
    resultId,
    accessToken,
    pairedResultId,
    currency,
    takeCard,
    holdTotal,
    checkout,
    origin,
    productType,
    suggestLabel,
    serviceLines,
    pricedTotal,
    pricedDiscount,
    paired,
    coupon,
  } = submitted;

  const platformLink = `${origin}/settings/results/${resultId}`;
  const telegramStatus: TelegramStatus = !takeCard && (await isOnlineResultNoticeOn())
    ? await sendTelegram(
        renderOnlineResultHeld({
          label: suggestLabel,
          email: input.email,
          serviceLines,
          currency,
          total: pricedTotal,
          cardTaken: takeCard,
          paired:
            paired && pairedResultId
              ? {
                  length: paired.length,
                  total: paired.total,
                  platformUrl: `${origin}/settings/results/${pairedResultId}`,
                }
              : null,
          platformUrl: platformLink,
          discount: coupon
            ? { code: coupon.code, amount: pricedDiscount, freeShipping: coupon.freeShipping }
            : null,
        }),
      )
    : "skipped";

  const emailStatus = takeCard
    ? ("skipped" as const)
    : await sendHeldEmail({
        to: input.email,
        resultId,
        accessToken,
        origin,
        productType,
        label: paired ? `${suggestLabel} + Mbolster ${paired.length}` : suggestLabel,
        amount: null,
        currency,
      });

  const statusPath = `/results/${resultId}?token=${accessToken}`;

  return NextResponse.json({
    ok: true,
    resultId,
    accessToken,
    authorizedAmount: takeCard ? holdTotal : null,
    ...(pairedResultId ? { pairedResultId } : {}),
    currency,
    checkoutUrl: checkout?.url ?? null,
    statusUrl: `${origin}${statusPath}`,
    cardRequestUrl: takeCard ? `${origin}${cardRequestPath(resultId, accessToken)}` : null,
    telegramStatus,
    emailStatus,
  });
}
