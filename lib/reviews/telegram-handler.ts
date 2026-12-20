import { MP_CONFIG_TELEGRAM_CHAT_ID } from "@/lib/telegram/notify";
import {
  answerCallback,
  deleteGroupMessage,
  editGroupCard,
  replyInChat,
  replyInGroup,
} from "@/lib/telegram/bot-api";
import {
  authorizeTelegramAction,
  redeemTelegramLinkCode,
  type TelegramDenial,
} from "@/lib/telegram/operators";
import { describeActions, telegramActionLabel, type TelegramAction } from "@/lib/telegram/roles";
import { isRateLimited } from "@/lib/rate-limit";
import {
  GOOGLE_CARD_HEADER,
  PREVIEW_CARD_PREFIX,
  PREVIEW_REVIEW_ID,
  REVIEW_CALLBACK_PREFIX,
  SHOP_CARD_HEADER,
  TEAM_NOTE_PREFIX,
  parseReviewCallback,
  type ReviewCallback,
  type ShopReviewForCard,
  renderGoogleReviewCard,
  renderShopReviewCard,
} from "@/lib/reviews/cards";
import { getGoogleReviewByCard, type GoogleReviewRow } from "@/lib/reviews/google-reviews";
import {
  claimGoogleReviewPost,
  executeGoogleReviewPost,
  markGoogleReviewReplied,
  setStaffDraft,
  skipGoogleReview,
  type Actor,
} from "@/lib/reviews/google-actions";
import {
  getShopReviewByCard,
  moderateShopReview,
  removeShopReviewReply,
  setShopReviewReply,
} from "@/lib/reviews/shop-reviews";
import { customerMatchLinkFor } from "@/lib/crm/google-review-match-server";

type TelegramUser = { id: number; username?: string; first_name?: string; last_name?: string };

export type ReviewTelegramUpdate = {
  message?: {
    message_id: number;
    chat: { id: number };
    from?: TelegramUser;
    text?: string;
    reply_to_message?: { message_id: number; text?: string };
  };
  callback_query?: {
    id: string;
    from: TelegramUser;
    message?: { message_id: number; chat: { id: number } };
    data?: string;
  };
};

const LINK_COMMAND = /^\/link(?:@\w+)?(?:\s+(.*))?$/i;

function isCardText(text: string | undefined, header: string): boolean {
  if (!text) return false;
  if (text.startsWith(header)) return true;
  return text.startsWith(PREVIEW_CARD_PREFIX) && text.split("\n")[1] === header;
}

const isGoogleCardText = (text: string | undefined) => isCardText(text, GOOGLE_CARD_HEADER);
const isShopCardText = (text: string | undefined) => isCardText(text, SHOP_CARD_HEADER);

export function isReviewUpdate(update: ReviewTelegramUpdate): boolean {
  const data = update.callback_query?.data;
  if (data) return data.startsWith(REVIEW_CALLBACK_PREFIX);
  const message = update.message;
  const text = message?.text?.trim();
  if (!message || !text) return false;
  if (LINK_COMMAND.test(text)) return true;
  const command = text.startsWith("/") && !text.startsWith(TEAM_NOTE_PREFIX);
  const card = message.reply_to_message?.text;
  return message.chat.id === MP_CONFIG_TELEGRAM_CHAT_ID && !command && (isGoogleCardText(card) || isShopCardText(card));
}

function deniedMessage(
  reason: TelegramDenial,
  action: TelegramAction,
  user: TelegramUser,
  roleName?: string,
): string {
  const what = telegramActionLabel(action).toLowerCase();
  switch (reason) {
    case "inactive":
      return "Your Telegram access is switched off. Ask an admin to turn it back on.";
    case "profile_archived":
      return "Your staff profile is archived, so your Telegram access is off. Ask an admin if this is a mistake.";
    case "member_inactive":
      return "Your Admin Panel login is deactivated, so your Telegram access is off. Ask an admin if this is a mistake.";
    case "member_invited":
      return "Your Admin Panel login hasn't been accepted yet. Sign in to the Admin Panel once with the invited email, then try again.";
    case "role_forbidden":
      return `Your login's role${roleName ? ` (${roleName})` : ""} doesn't include "${what}". Ask an Owner to turn it on under Users & permissions → Roles.`;
    case "forbidden":
      return `Your Telegram access doesn't include "${what}". Ask an admin to turn it on under Users & permissions → Telegram.`;
    case "not_linked":
      return `You're not set up for review cards yet. Ask an admin to link your staff profile under Settings → Users & permissions → Telegram, then send /link with your code. (Your Telegram ID: ${user.id})`;
  }
}

function linkedButOff(reason: TelegramDenial): string {
  switch (reason) {
    case "profile_archived":
      return "Your staff profile is archived. Ask an admin if this is a mistake.";
    case "member_inactive":
      return "Your Admin Panel login is deactivated. Ask an admin if this is a mistake.";
    case "member_invited":
      return "Sign in to the Admin Panel once with the invited email first.";
    default:
      return "Ask an admin to check your access under Users & permissions → Telegram.";
  }
}

async function authorize(
  user: TelegramUser,
  action: TelegramAction,
): Promise<
  | { ok: true; actor: Actor; actions: TelegramAction[] }
  | { ok: false; message: string; linked: boolean }
> {
  const auth = await authorizeTelegramAction(user.id, action);
  if (!auth.ok) {
    return {
      ok: false,
      linked: auth.reason !== "not_linked",
      message: deniedMessage(auth.reason, action, user, auth.roleName),
    };
  }
  return {
    ok: true,
    actor: { telegramUserId: user.id, name: auth.name },
    actions: auth.actions,
  };
}

const PREVIEW_EFFECT: Record<ReviewCallback["action"], string> = {
  post: "publish the reply on Google Maps",
  done: "record that you posted the reply on Google Maps yourself",
  skip: "remove this card without replying",
  approve: "show the review on the product page",
  reject: "hide the review from the shop",
  unreply: "remove our reply from under the review on the product page",
};

function actionFor(cb: ReviewCallback): TelegramAction {
  if (cb.source === "google") return "telegram.google-review-reply";
  return cb.action === "unreply" ? "telegram.shop-review-reply" : "telegram.shop-review-moderate";
}

async function showGoogleCard(row: GoogleReviewRow | undefined, messageId: number): Promise<void> {
  if (!row) return;
  const card = renderGoogleReviewCard(row, { possibleCustomerMatch: await customerMatchLinkFor(row.id) });
  await editGroupCard(messageId, card, card.replyMarkup);
}

async function showShopCard(review: ShopReviewForCard | null, messageId: number, actedBy?: string | null): Promise<void> {
  if (!review) return;
  const card = renderShopReviewCard(review, actedBy);
  await editGroupCard(messageId, card, card.replyMarkup);
}

async function handleCallback(cq: NonNullable<ReviewTelegramUpdate["callback_query"]>): Promise<void> {
  const parsed = parseReviewCallback(cq.data ?? "");
  const messageId = cq.message?.message_id;
  if (!parsed || !messageId || cq.message?.chat.id !== MP_CONFIG_TELEGRAM_CHAT_ID) {
    await answerCallback(cq.id, "This button isn't valid any more.", true);
    return;
  }

  const auth = await authorize(cq.from, actionFor(parsed));
  if (!auth.ok) {
    await answerCallback(cq.id, auth.message, true);
    return;
  }

  if (parsed.id === PREVIEW_REVIEW_ID) {
    await answerCallback(
      cq.id,
      `✅ You're set up as ${auth.actor.name} (${describeActions(auth.actions)}). On a real review, this button would ${PREVIEW_EFFECT[parsed.action]}.`,
      true,
    );
    return;
  }

  if (parsed.source === "shop" && parsed.action === "unreply") {
    const result = await removeShopReviewReply(parsed.id);
    if (!result.review) {
      await answerCallback(cq.id, "This review no longer exists.", true);
      return;
    }
    await answerCallback(
      cq.id,
      result.ok ? "Reply removed — it's gone from the product page." : "There's no reply to remove — check the updated card.",
      !result.ok,
    );
    await showShopCard(result.review, messageId);
    return;
  }

  if (parsed.source === "shop") {
    const decision = parsed.action === "approve" ? "approved" : "rejected";
    const result = await moderateShopReview(parsed.id, decision, { chatId: MP_CONFIG_TELEGRAM_CHAT_ID, messageId });
    const refusal = result.ok ? null : result.message;
    if (!result.review) {
      await answerCallback(cq.id, refusal ?? "This review no longer exists.", true);
      return;
    }
    await answerCallback(
      cq.id,
      result.ok ? (decision === "approved" ? "Approved — it's on the product page." : "Rejected.") : (refusal ?? `Already ${result.review.status}.`),
      Boolean(refusal),
    );
    await showShopCard(result.review, messageId, result.ok ? auth.actor.name : null);
    return;
  }

  if (parsed.action === "post") {
    const claim = await claimGoogleReviewPost(parsed.id, parsed.version, auth.actor);
    if (!claim.ok) {
      await answerCallback(cq.id, claim.message, true);
      await showGoogleCard(claim.row, messageId);
      return;
    }
    await answerCallback(cq.id, "Posting to Google Maps…");
    await showGoogleCard(claim.row, messageId);
    const result = await executeGoogleReviewPost(claim.row);
    await showGoogleCard(result.row, messageId);
    if (!result.ok) await replyInGroup(`❌ Google did not take the reply: ${result.message}`, messageId);
    return;
  }

  if (parsed.action === "done") {
    const result = await markGoogleReviewReplied(parsed.id, parsed.version, auth.actor);
    await answerCallback(cq.id, result.ok ? "Marked replied." : result.message, !result.ok);
    await showGoogleCard(result.row, messageId);
    return;
  }

  const result = await skipGoogleReview(parsed.id, auth.actor);
  await answerCallback(cq.id, result.ok ? "Skipped — no reply will be posted." : result.message, !result.ok);
  if (!result.ok || !(await deleteGroupMessage(messageId))) await showGoogleCard(result.row, messageId);
}

async function handleShopStaffReply(
  message: NonNullable<ReviewTelegramUpdate["message"]>,
  from: TelegramUser,
  cardId: number,
  text: string,
): Promise<void> {
  const review = await getShopReviewByCard(message.chat.id, cardId);
  if (!review) return;

  const auth = await authorize(from, "telegram.shop-review-reply");
  if (!auth.ok) {
    if (auth.linked) await replyInGroup(auth.message, message.message_id);
    return;
  }

  const result = await setShopReviewReply(review.id, text, auth.actor);
  await showShopCard(result.review, cardId);
  if (!result.ok) {
    await replyInGroup(result.message ? `❌ ${result.message}` : "This review no longer exists.", message.message_id);
    return;
  }
  await replyInGroup(
    result.review.status === "approved"
      ? "💬 Reply posted — it's under the review on the product page. Reply to the card again to change it."
      : "💬 Reply saved — it shows under the review once the review is approved. Reply to the card again to change it.",
    message.message_id,
  );
}

async function handleStaffReply(message: NonNullable<ReviewTelegramUpdate["message"]>): Promise<void> {
  const from = message.from;
  const cardId = message.reply_to_message?.message_id;
  const text = message.text?.trim();
  if (!from || !cardId || !text || text.startsWith(TEAM_NOTE_PREFIX)) return;
  const shop = isShopCardText(message.reply_to_message?.text);

  if (message.reply_to_message?.text?.startsWith(PREVIEW_CARD_PREFIX)) {
    const auth = await authorize(from, shop ? "telegram.shop-review-reply" : "telegram.google-review-reply");
    const effect = shop
      ? "your wording would become our public reply under the review on the product page (once the review is approved)"
      : "your wording would replace the draft and you'd tap ✅ Post reply to publish it";
    await replyInGroup(
      auth.ok
        ? `🧪 On a real card, ${effect}. You're set up as ${auth.actor.name} (${describeActions(auth.actions)}).`
        : auth.message,
      message.message_id,
    );
    return;
  }

  if (shop) {
    await handleShopStaffReply(message, from, cardId, text);
    return;
  }

  const row = await getGoogleReviewByCard(message.chat.id, cardId);
  if (!row) return;

  const auth = await authorize(from, "telegram.google-review-reply");
  if (!auth.ok) {
    if (auth.linked) await replyInGroup(auth.message, message.message_id);
    return;
  }
  if (row.status !== "pending") {
    await replyInGroup("This review has already been dealt with — nothing changed.", message.message_id);
    return;
  }

  const result = await setStaffDraft(row, text, auth.actor);
  if (!result.ok) {
    await replyInGroup(`❌ ${result.message}`, message.message_id);
    await showGoogleCard(result.row, cardId);
    return;
  }
  await showGoogleCard(result.row, cardId);
  await replyInGroup("📝 Draft updated. Tap ✅ Post reply on the card to publish it on Google Maps.", message.message_id);
}

async function handleLink(message: NonNullable<ReviewTelegramUpdate["message"]>): Promise<void> {
  const from = message.from;
  if (!from) return;
  const code = LINK_COMMAND.exec(message.text?.trim() ?? "")?.[1]?.trim();
  const reply = (text: string) => replyInChat(message.chat.id, text, message.message_id);

  if (!code) {
    await reply("Usage: /link CODE — an admin gets the code from Settings → Users & permissions → Telegram.");
    return;
  }
  if (isRateLimited({ bucket: "telegram-link", key: String(from.id), windowMs: 10 * 60_000, max: 5 })) {
    await reply("Too many attempts. Wait ten minutes and try again.");
    return;
  }

  const result = await redeemTelegramLinkCode(code, { id: from.id, username: from.username ?? null });
  if (result.ok) {
    if (result.denial) {
      await reply(`✅ Linked as ${result.name}, but you can't act on cards yet. ${linkedButOff(result.denial)}`);
    } else if (result.actions.length === 0) {
      await reply(
        `✅ Linked as ${result.name}, but your access doesn't include any Telegram actions yet. Ask an admin to turn them on under Users & permissions.`,
      );
    } else {
      await reply(
        `✅ Linked. You're set up as ${result.name} (${describeActions(result.actions)}) and can act on cards in the mpillow group.`,
      );
    }
    return;
  }
  const messages: Record<typeof result.reason, string> = {
    invalid: "That code isn't valid. Ask an admin for a new one.",
    expired: "That code has expired. Ask an admin for a new one.",
    inactive: "That access is switched off. Ask an admin to turn it back on.",
    taken: `This Telegram account is already linked to ${result.takenBy ?? "someone else"}. Ask an admin to unlink that profile first.`,
  };
  await reply(messages[result.reason]);
}

export async function handleReviewUpdate(update: ReviewTelegramUpdate): Promise<void> {
  try {
    if (update.callback_query) {
      await handleCallback(update.callback_query);
      return;
    }
    const message = update.message;
    if (!message?.text) return;
    if (LINK_COMMAND.test(message.text.trim())) {
      await handleLink(message);
      return;
    }
    await handleStaffReply(message);
  } catch (error) {
    console.error("[reviews] telegram update failed", error);
    if (update.callback_query) await answerCallback(update.callback_query.id, "Something went wrong — try again.", true);
  }
}
