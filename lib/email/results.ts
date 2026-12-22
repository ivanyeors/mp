import { renderEmailShell } from "./base";
import {
  amountPanel,
  bulletList,
  heading,
  infoList,
  link,
  paragraph,
  paragraphHtml,
  statusPill,
} from "./components";
import { defaultEmailCopy, defineEmailCopy, fillCopy, type EmailCopy, type EmailCopySpec } from "./copy";
import { formatSgDateTime, money } from "./format";
import { escapeHtml } from "./html";
import { LAYOUT, SPACE } from "./theme";
import { planCapture } from "@/lib/authorization-hold/settlement-plan";
import type { RenderedEmail } from "./types";

function productName(productType: string | null): string {
  return productType === "bolster" ? "Mbolster" : "Mpillow";
}

export function statusUrl(
  origin: string,
  resultId: string,
  accessToken: string | null,
): string {
  const base = `${origin}/results/${encodeURIComponent(resultId)}`;
  return accessToken ? `${base}?token=${encodeURIComponent(accessToken)}` : base;
}

const STATUS_PAGE_LABEL = "status page";

const DECIDE_ANCHOR = "#decide";
const REORDER_ANCHOR = "#reorder";

function reorderUrl(url: string): string {
  return `${url}${REORDER_ANCHOR}`;
}

function cancelUrl(url: string): string {
  return `${url}${DECIDE_ANCHOR}`;
}

const CANCEL_LABEL = "cancel this order";
const RESTART_LABEL = "start a new customisation";

type CopyValues = Record<string, string | number | null | undefined>;

function withLink(
  raw: string,
  values: CopyValues,
  token: string,
  target: { href: string; label: string },
): string {
  return raw
    .split(`{${token}}`)
    .map((piece) => escapeHtml(fillCopy(piece, values)))
    .join(link(target));
}

function cancelLineHtml(raw: string, values: CopyValues, url: string): string {
  return paragraphHtml(withLink(raw, values, "cancel_link", { href: cancelUrl(url), label: CANCEL_LABEL }), {
    muted: true,
    top: 4,
  });
}

function cancelLineText(line: string, url: string): string[] {
  return ["", line, cancelUrl(url)];
}

function filled<K extends string>(copy: EmailCopy<K>, values: CopyValues): EmailCopy<K> {
  const out = {} as EmailCopy<K>;
  for (const k of Object.keys(copy) as K[]) out[k] = fillCopy(copy[k], values);
  return out;
}

const SUBJECT_HINT = "Also the heading at the top of the email.";
const linkHint = (token: string) => `Keep {${token}} in it: that is the link.`;
const factHint = (fact: string) => `A payment fact: however it is worded, it must still say ${fact}.`;

const HOLD = "With a card hold";
const LAST_DAY = "Last day";
const NO_CARD = "No card (assisted)";
const FINISH = "Cover, case and shipping still to choose";

const PRODUCT_NAME = { product_name: 'The product: "Mpillow", or "Mbolster" for a bolster' };
const STATUS_PAGE_LINK = { status_page_link: 'The words "status page", linked to the customer\'s status page' };
const CANCEL_LINK = { cancel_link: 'The words "cancel this order", linked to where they cancel on their status page' };
const RESTART_LINK = { restart_link: 'The words "start a new customisation", linked to the configurator' };

const ACCEPT_OR_DECLINE = "Accept or decline on the status page. Accept captures payment; Decline releases your hold.";
const ACCEPT_OR_DECLINE_FACT = factHint("that Accept captures payment and Decline releases the hold");
const PAY_TO_CONFIRM_FACT = factHint("that nothing is charged until they pay");
const CANCEL_LINE = {
  label: "Cancel line",
  default: "Changed your mind? You can {cancel_link} on the same page.",
  hint: linkHint("cancel_link"),
};

export const RESULT_EMAIL_COPY = {
  held: defineEmailCopy({
    id: "results.held",
    name: "Customisation under review",
    description:
      "Sent when a customer submits a customisation: under review when they authorised a card hold, or being made when it came in with no card (assisted).",
    placeholders: PRODUCT_NAME,
    fields: {
      intro: { label: "Message", default: "Thanks for submitting your custom {product_name}." },
      subject_hold: { label: "Subject", default: "Your {product_name} is under review", hint: SUBJECT_HINT, group: HOLD },
      preheader_hold: {
        label: "Inbox preview line",
        default: "We've received your custom {product_name}. Nothing has been charged yet.",
        hint: factHint("that nothing has been charged yet"),
        group: HOLD,
      },
      hold_note: {
        label: "Under the authorized amount",
        default: "Not charged yet — we only capture payment once you accept.",
        hint: factHint("that nothing is charged until they accept"),
        group: HOLD,
      },
      closing_hold: {
        label: "Closing line",
        default: "You will be able to accept or decline once an operator finishes review.",
        optional: true,
        group: HOLD,
      },
      button_hold: { label: "Button", default: "Track your review status", group: HOLD },
      subject_no_card: {
        label: "Subject",
        default: "We've received your {product_name} measurements",
        hint: SUBJECT_HINT,
        group: NO_CARD,
      },
      preheader_no_card: {
        label: "Inbox preview line",
        default: "We've received your custom {product_name}. There's nothing to pay yet.",
        hint: factHint("that there is nothing to pay yet"),
        group: NO_CARD,
      },
      closing_no_card: {
        label: "Closing line",
        default: "Our team is making your {product_name} now. We'll email you when it's ready, with the final price.",
        optional: true,
        group: NO_CARD,
      },
      button_no_card: { label: "Button", default: "Track your build", group: NO_CARD },
    },
  }),
  card_request: defineEmailCopy({
    id: "results.card_request",
    name: "Card request",
    description:
      "Sent when Staff set up a customisation with a customer and send the link for them to authorise the card hold on their own phone.",
    placeholders: { ...PRODUCT_NAME, expires_on: "The date the link stops working" },
    fields: {
      subject: { label: "Subject", default: "Reserve your custom {product_name}", hint: SUBJECT_HINT },
      preheader: {
        label: "Inbox preview line",
        default: "One step left: authorise your card. Nothing is charged today.",
        hint: factHint("that nothing is charged today"),
      },
      intro: {
        label: "Message",
        default: "Your custom {product_name} is saved. Authorise your card to send it to our team.",
      },
      hold_note: {
        label: "Under the amount",
        default: "This only reserves the amount. We charge it once you accept the final build.",
        hint: factHint("that nothing is charged until they accept"),
      },
      expiry_line: { label: "When the link stops working", default: "This link works until {expires_on}." },
      button: { label: "Button", default: "Authorise my card" },
    },
  }),
  assigned: defineEmailCopy({
    id: "results.assigned",
    name: "Final build ready",
    description:
      "Sent when Staff assign the final build, and when they resend the payment request at an unchanged price: the customer accepts or declines it (card hold), pays for it (assisted), or first chooses cover, case and shipping.",
    placeholders: { ...PRODUCT_NAME, ...CANCEL_LINK },
    fields: {
      intro: { label: "Message", default: "Your final {product_name} build is ready for review." },
      cancel_line: CANCEL_LINE,
      subject_hold: { label: "Subject", default: "Your final build is ready", hint: SUBJECT_HINT, group: HOLD },
      preheader_hold: {
        label: "Inbox preview line",
        default: "Your final {product_name} build is ready for you to accept or decline.",
        group: HOLD,
      },
      closing_hold: { label: "Under the price", default: ACCEPT_OR_DECLINE, hint: ACCEPT_OR_DECLINE_FACT, group: HOLD },
      button_hold: { label: "Button", default: "Review your final build", group: HOLD },
      subject_no_card: {
        label: "Subject",
        default: "Your final build is ready — payment due",
        hint: SUBJECT_HINT,
        group: NO_CARD,
      },
      preheader_no_card: {
        label: "Inbox preview line",
        default: "Your final {product_name} build is priced and ready — review it and pay to confirm.",
        group: NO_CARD,
      },
      closing_no_card: {
        label: "Under the price",
        default: "Review your build on the status page and pay there to confirm your order. Nothing is charged until you do.",
        hint: PAY_TO_CONFIRM_FACT,
        group: NO_CARD,
      },
      button_no_card: { label: "Button", default: "Review and pay", group: NO_CARD },
      subject_finish: {
        label: "Subject",
        default: "Your build is ready — choose your finish",
        hint: SUBJECT_HINT,
        group: FINISH,
      },
      preheader_finish: {
        label: "Inbox preview line",
        default: "Your {product_name} fillings are built — choose your cover, case and shipping.",
        group: FINISH,
      },
      closing_finish: {
        label: "Under the price",
        default:
          "Our team has built your fillings. Choose your cover, case and shipping to see your final price, then pay to confirm your order. Nothing is charged until you do.",
        hint: PAY_TO_CONFIRM_FACT,
        group: FINISH,
      },
      button_finish: { label: "Button", default: "Choose your finish", group: FINISH },
    },
  }),
  updated: defineEmailCopy({
    id: "results.updated",
    name: "Build updated",
    description:
      "Sent when Staff request payment again after changing a build and its price moved: the build as it is now, the new total, and what that means for the customer's card.",
    placeholders: { ...PRODUCT_NAME, ...STATUS_PAGE_LINK, ...CANCEL_LINK },
    fields: {
      subject: { label: "Subject", default: "Your {product_name} build has been updated", hint: SUBJECT_HINT },
      preheader_changed: {
        label: "Inbox preview line, new price",
        default: "Your {product_name} build changed — here is the new spec and what it costs.",
        hint: "When the total moved from what they were last quoted.",
      },
      preheader_unchanged: {
        label: "Inbox preview line, no earlier price",
        default: "Your {product_name} build changed — here is the updated spec.",
        hint: "When there is no earlier total to compare, or it did not move.",
      },
      intro: { label: "Message", default: "We've updated your custom {product_name}. Here is the build as it stands now." },
      status_line: {
        label: "After the closing line",
        default: "You can see the full build any time on its {status_page_link}.",
        hint: linkHint("status_page_link"),
        optional: true,
      },
      cancel_line: CANCEL_LINE,
      closing_hold: { label: "Closing line", default: ACCEPT_OR_DECLINE, hint: ACCEPT_OR_DECLINE_FACT, group: HOLD },
      button_hold: { label: "Button", default: "Review your updated build", group: HOLD },
      closing_no_card: {
        label: "Closing line",
        default:
          "Review the updated build on the status page and pay there to confirm your order. Nothing is charged until you do.",
        hint: PAY_TO_CONFIRM_FACT,
        group: NO_CARD,
      },
      button_no_card: { label: "Button", default: "Review and pay", group: NO_CARD },
    },
  }),
  balance_due: defineEmailCopy({
    id: "results.balance_due",
    name: "Payment reminder",
    description:
      "Sent by the daily job to a customer whose finished build is waiting for them to pay, or to choose its cover, case and shipping.",
    placeholders: {
      ...PRODUCT_NAME,
      ...STATUS_PAGE_LINK,
      ...CANCEL_LINK,
      ends: "When the card hold ends, e.g. Fri, 14 Nov 2026, 3:00 pm (last-day reminder only)",
    },
    fields: {
      subject: { label: "Subject", default: "Your {product_name} is built and waiting", hint: SUBJECT_HINT },
      cancel_line: CANCEL_LINE,
      preheader_due: {
        label: "Inbox preview line",
        default: "Your {product_name} is ready — it just needs payment to go into production.",
        group: "Payment due",
      },
      intro_due: {
        label: "Message",
        default: "Your custom {product_name} is finished and waiting for payment.",
        group: "Payment due",
      },
      due_note: {
        label: "Under the total",
        default: "Nothing charged yet — payment confirms your order.",
        hint: factHint("that nothing has been charged yet"),
        group: "Payment due",
      },
      body_due: {
        label: "Pay line",
        default: "Review the full build on its {status_page_link} and pay there to send it into production.",
        hint: linkHint("status_page_link"),
        group: "Payment due",
      },
      button_due: { label: "Button", default: "Review and pay", group: "Payment due" },
      preheader_finish: {
        label: "Inbox preview line",
        default: "Your {product_name} is ready — choose your finish to see the final price.",
        group: FINISH,
      },
      intro_finish: {
        label: "Message",
        default: "Your custom {product_name} fillings are built and waiting for you.",
        group: FINISH,
      },
      body_finish: {
        label: "Choose line",
        default:
          "Choose your cover, case and shipping on its {status_page_link} to see your final price. Nothing is charged until you pay.",
        hint: `${linkHint("status_page_link")} ${PAY_TO_CONFIRM_FACT}`,
        group: FINISH,
      },
      button_finish: { label: "Button", default: "Choose your finish", group: FINISH },
      subject_last_day: {
        label: "Subject",
        default: "Last day for your {product_name}",
        hint: SUBJECT_HINT,
        group: LAST_DAY,
      },
      last_day_note: {
        label: "Last-day line",
        default:
          "Your card hold ends on {ends}. If the build isn't paid for by then, we cancel it and release the hold.",
        hint: "Shown at the top of the one reminder sent in the last 24 hours before the card hold ends.",
        group: LAST_DAY,
      },
    },
  }),
  declined: defineEmailCopy({
    id: "results.declined",
    name: "Order cancelled by customer",
    description:
      "Sent when a customer declines their build on the status page: confirms the cancellation, and that nothing was charged.",
    placeholders: {
      ...PRODUCT_NAME,
      released_amount: "The card hold released, e.g. SGD 428.00",
      ...RESTART_LINK,
    },
    fields: {
      subject: { label: "Subject", default: "Your {product_name} order is cancelled", hint: SUBJECT_HINT },
      preheader: {
        label: "Inbox preview line",
        default: "Your {product_name} order is cancelled. Nothing was charged.",
        hint: factHint("that nothing was charged"),
      },
      intro: { label: "Message", default: "Your custom {product_name} order has been cancelled, as you asked." },
      money_hold: {
        label: "Money line",
        default:
          "Your card was never charged. The {released_amount} authorization hold has been released — depending on your bank it can take a few days to disappear from your statement.",
        hint: factHint("that the card was never charged and its hold has been released"),
        group: HOLD,
      },
      money_no_card: {
        label: "Money line",
        default: "Nothing was charged, and there is nothing outstanding.",
        hint: factHint("that nothing was charged and nothing is owed"),
        group: NO_CARD,
      },
      reorder_note: {
        label: "Reorder line",
        default:
          "Changed your mind? You do not have to start over — this exact build is still on its status page, and one button rebuilds it at today's prices.",
        group: "Reorder offered",
      },
      restart_line: {
        label: "Start-again line",
        default: "Or {restart_link} from scratch.",
        hint: linkHint("restart_link"),
        optional: true,
        group: "Reorder offered",
      },
      button_reorder: { label: "Button", default: "Reorder this {product_name}", group: "Reorder offered" },
      restart_note: {
        label: "Start-again line",
        default: "Changed your mind? You can start a new customisation whenever you like.",
        hint: "When the customer has no link to their status page, so cannot reorder.",
        group: "No reorder",
      },
      button_restart: { label: "Button", default: "Start a new {product_name}", group: "No reorder" },
    },
  }),
  hold_expired: defineEmailCopy({
    id: "results.hold_expired",
    name: "Hold expired",
    description:
      "Sent by the daily job when a customisation's card hold is released unused: it was not reviewed in time, or the finished build was not paid for in time.",
    placeholders: STATUS_PAGE_LINK,
    fields: {
      preheader: {
        label: "Inbox preview line",
        default: "Your authorization hold has been released — nothing was charged.",
        hint: factHint("that the hold was released and nothing was charged"),
      },
      status_line: {
        label: "Status page line",
        default: "You can still view this customisation on its {status_page_link}.",
        hint: linkHint("status_page_link"),
        optional: true,
      },
      button_restart: {
        label: "Button, start again",
        default: "Start customisation again",
        hint: "When there is no build to reorder: it opens the configurator.",
      },
      subject_unreviewed: {
        label: "Subject",
        default: "Your customisation hold has expired",
        hint: SUBJECT_HINT,
        group: "Not reviewed in time",
      },
      lead_unreviewed: {
        label: "Message",
        default: "Your customisation review window has expired and your card authorization hold has been released.",
        hint: factHint("that the card hold has been released"),
        group: "Not reviewed in time",
      },
      subject_unpaid: {
        label: "Subject",
        default: "Your customisation hold has expired — nothing was charged",
        hint: `${SUBJECT_HINT} ${factHint("that nothing was charged")}`,
        group: "Built but not paid for",
      },
      lead_unpaid: {
        label: "Message",
        default:
          "Your final build was ready, but it was not paid for in time, so your card authorization hold has been released. Nothing was charged.",
        hint: factHint("that the hold has been released and nothing was charged"),
        group: "Built but not paid for",
      },
      closing_reorder: {
        label: "Reorder line",
        default:
          "The build itself is not lost. Reorder it from its status page and we will put the same one back together at today's prices — no need to answer the questions again.",
        optional: true,
        group: "Built but not paid for",
      },
      button_reorder: { label: "Button, reorder", default: "Reorder this build", group: "Built but not paid for" },
      closing_unpaid: {
        label: "Closing line, no reorder",
        default: "Nothing was charged, and there is nothing outstanding.",
        hint: `When the customer has no link to their status page, so cannot reorder. ${factHint("that nothing was charged and nothing is owed")}`,
        optional: true,
        group: "Built but not paid for",
      },
    },
  }),
  paired_mbolster_removed: defineEmailCopy({
    id: "results.paired_mbolster_removed",
    name: "Paired build — Mbolster removed",
    description:
      "Sent when the Mbolster of a Paired build ends on its own while its Mpillow carries on; once the Mpillow is built, it is that Mpillow's ready email too.",
    placeholders: {},
    fields: {
      subject_waiting: {
        label: "Subject",
        default: "Your Mbolster has been removed from your order",
        hint: SUBJECT_HINT,
        group: "Mpillow still being made",
      },
      preheader_waiting: {
        label: "Inbox preview line",
        default: "Your Mbolster was removed; your Mpillow is unaffected.",
        group: "Mpillow still being made",
      },
      lead_waiting: {
        label: "Message",
        default:
          "We could not go ahead with your Mbolster, so it has been removed from your order. Nothing will be charged for it, and your Mpillow is unaffected.",
        hint: factHint("that nothing will be charged for the Mbolster"),
        group: "Mpillow still being made",
      },
      button_waiting: { label: "Button", default: "View your order", group: "Mpillow still being made" },
      subject_ready: {
        label: "Subject",
        default: "Your Mpillow is ready — your Mbolster was removed",
        hint: SUBJECT_HINT,
        group: "Mpillow ready",
      },
      preheader_ready: {
        label: "Inbox preview line",
        default: "Your Mpillow is ready to review and accept.",
        group: "Mpillow ready",
      },
      lead_ready: {
        label: "Message",
        default:
          "Your Mpillow is built and ready for you to review and accept. We could not go ahead with your Mbolster, so it has been removed from the order — nothing will be charged for it.",
        hint: factHint("that nothing will be charged for the Mbolster"),
        group: "Mpillow ready",
      },
      button_ready: { label: "Button", default: "Review your Mpillow", group: "Mpillow ready" },
    },
  }),
  restocked: defineEmailCopy({
    id: "results.restocked",
    name: "Pre-order restocked",
    description: "Sent once by the daily job when the stock a Pre-order customisation was waiting on is back.",
    placeholders: STATUS_PAGE_LINK,
    fields: {
      subject: { label: "Subject", default: "Your customisation has been restocked", hint: SUBJECT_HINT },
      preheader: { label: "Inbox preview line", default: "The inventory for your customisation is back in stock." },
      intro: { label: "Message", default: "Good news — the inventory for your customisation has been restocked." },
      sign_in: { label: "Sign-in line", default: "Sign in in a few days to track your customisation (Result) status." },
      status_line: {
        label: "Status page line",
        default: "You can also view this customisation on its {status_page_link}.",
        hint: linkHint("status_page_link"),
        optional: true,
      },
      button: { label: "Button", default: "Sign in" },
    },
  }),
} satisfies Record<string, EmailCopySpec>;

type CopyOf<T extends keyof typeof RESULT_EMAIL_COPY> = EmailCopy<
  keyof (typeof RESULT_EMAIL_COPY)[T]["fields"] & string
>;

export function renderResultHeldEmail(p: {
  origin: string;
  resultId: string;
  accessToken: string;
  productType: "pillow" | "bolster";
  label: string;
  amount: number | null;
  currency: string;
}, copy: CopyOf<"held"> = defaultEmailCopy(RESULT_EMAIL_COPY.held)): RenderedEmail {
  const name = productName(p.productType);
  const url = statusUrl(p.origin, p.resultId, p.accessToken);
  const amount = p.amount == null ? null : money(p.amount, p.currency);
  const t = filled(copy, { product_name: name });
  const subject = amount ? t.subject_hold : t.subject_no_card;
  const trackLabel = amount ? t.button_hold : t.button_no_card;
  const closing = amount ? t.closing_hold : t.closing_no_card;

  const text = [
    t.intro,
    "",
    p.label,
    ...(amount ? [`Authorized amount: ${amount}`, t.hold_note] : []),
    "",
    `${trackLabel}:`,
    url,
    ...(closing ? ["", closing] : []),
  ].join("\n");

  const html = renderEmailShell({
    title: subject,
    preheader: amount ? t.preheader_hold : t.preheader_no_card,
    bodyHtml: `${statusPill(amount ? "Under review" : "Being made", "warning")}
${paragraph(t.intro, { top: 16 })}
${infoList([{ label: "Configuration", value: p.label }])}
${
      amount
        ? amountPanel({
            label: "Authorized amount",
            amount,
            caption: t.hold_note,
          })
        : ""
    }
${closing ? paragraph(closing, { muted: true }) : ""}`,
    cta: { href: url, label: trackLabel },
  });

  return { subject, text, html };
}

export function renderCardRequestEmail(p: {
  origin: string;
  resultId: string;
  accessToken: string;
  productType: "pillow" | "bolster";
  label: string;
  amount: number;
  currency: string;
  expiresOn: string;
}, copy: CopyOf<"card_request"> = defaultEmailCopy(RESULT_EMAIL_COPY.card_request)): RenderedEmail {
  const url = statusUrl(p.origin, p.resultId, p.accessToken);
  const amount = money(p.amount, p.currency);
  const t = filled(copy, { product_name: productName(p.productType), expires_on: p.expiresOn });

  const text = [
    t.intro,
    "",
    p.label,
    `Amount to reserve: ${amount}`,
    t.hold_note,
    "",
    `${t.button}:`,
    url,
    "",
    t.expiry_line,
  ].join("\n");

  const html = renderEmailShell({
    title: t.subject,
    preheader: t.preheader,
    bodyHtml: `${statusPill("Awaiting your card", "warning")}
${paragraph(t.intro, { top: 16 })}
${infoList([{ label: "Configuration", value: p.label }])}
${amountPanel({ label: "Amount to reserve", amount, caption: t.hold_note })}
${paragraph(t.expiry_line, { muted: true })}`,
    cta: { href: url, label: t.button },
  });

  return { subject: t.subject, text, html };
}

export interface ResultPricing {
  subtotal: number;
  shipping: number;
  tax: number;
  total: number;
  currency: string;
  authorized: number | null;
  services?: Array<{ label: string; amount: number }>;
  lineDiscounts?: number;
  discount?: { code: string; amount: number };
}

function serviceRows(pricing: ResultPricing): Array<{ label: string; value: string }> {
  return (pricing.services ?? []).map((s) => ({ label: s.label, value: money(s.amount, pricing.currency) }));
}

function discountRows(pricing: ResultPricing): Array<{ label: string; value: string }> {
  const lineDiscounts = pricing.lineDiscounts ?? 0;
  const lines = lineDiscounts > 0 ? [{ label: "Add-on discounts", value: `−${money(lineDiscounts, pricing.currency)}` }] : [];
  if (!pricing.discount) return lines;
  return [
    ...lines,
    {
      label: `Discount (${pricing.discount.code})`,
      value:
        pricing.discount.amount > 0
          ? `−${money(pricing.discount.amount, pricing.currency)}`
          : "Free shipping",
    },
  ];
}

function beforeShipping(pricing: ResultPricing): number {
  return Math.round((pricing.subtotal - (pricing.lineDiscounts ?? 0)) * 100) / 100;
}

function buildSpecRows(p: {
  productType: string;
  size: string | null;
  tier: string | null;
  length: string | null;
}): Array<{ label: string; value: string }> {
  return p.productType === "bolster"
    ? [{ label: "Length", value: p.length ?? "—" }]
    : [
        { label: "Size", value: p.size ?? "—" },
        { label: "Tier", value: p.tier ?? "—" },
      ];
}

function buildSectionsHtml(p: {
  fillingSummary: string[];
  preferences: string[];
  addons: string[];
}): string {
  const section = (label: string, items: string[]): string =>
    items.length > 0
      ? `${heading(label, 3, { top: LAYOUT.gutter, bottom: SPACE.sm })}${bulletList(items)}`
      : "";
  return [
    section("Fillings", p.fillingSummary),
    section("Preferences", p.preferences),
    section("Add-ons", p.addons),
  ].join("\n");
}

export function renderResultAssignedEmail(p: {
  origin: string;
  resultId: string;
  accessToken: string;
  productType: string;
  size: string | null;
  tier: string | null;
  length: string | null;
  fillingSummary: string[];
  preferences: string[];
  addons: string[];
  pricing: ResultPricing | null;
  needsFinish?: boolean;
  paired?: { label: string; total: number } | null;
  previousTotal?: number | null;
}, copy: CopyOf<"assigned"> = defaultEmailCopy(RESULT_EMAIL_COPY.assigned)): RenderedEmail {
  const name = productName(p.productType);
  const shownTotal = p.pricing ? Math.round((p.pricing.total + (p.paired?.total ?? 0)) * 100) / 100 : null;
  const previouslyQuoted =
    p.pricing && shownTotal != null && p.previousTotal != null && Math.abs(p.previousTotal - shownTotal) >= 0.005
      ? money(p.previousTotal, p.pricing.currency)
      : null;
  const url = statusUrl(p.origin, p.resultId, p.accessToken);
  const hasHold = p.pricing?.authorized != null;
  const finish = Boolean(p.needsFinish) && !hasHold;
  const values = { product_name: name, cancel_link: CANCEL_LABEL };
  const t = filled(copy, values);
  const voice = <T>(hold: T, finishing: T, noCard: T): T => (hasHold ? hold : finish ? finishing : noCard);
  const subject = voice(t.subject_hold, t.subject_finish, t.subject_no_card);
  const ctaLabel = voice(t.button_hold, t.button_finish, t.button_no_card);
  const closing = voice(t.closing_hold, t.closing_finish, t.closing_no_card);
  const sizeLine =
    p.productType === "bolster"
      ? `Length: ${p.length ?? "—"}`
      : `Size: ${p.size ?? "—"} · Tier: ${p.tier ?? "—"}`;

  const priceLines = finish
    ? p.pricing
      ? [`From: ${money(beforeShipping(p.pricing), p.pricing.currency)} (before shipping)`]
      : []
    : p.pricing
    ? [
        ...serviceRows(p.pricing).map((r) => `${r.label}: ${r.value}`),
        `Subtotal: ${money(p.pricing.subtotal, p.pricing.currency)}`,
        ...discountRows(p.pricing).map((r) => `${r.label}: ${r.value}`),
        `Shipping: ${money(p.pricing.shipping, p.pricing.currency)}`,
        `Tax: ${money(p.pricing.tax, p.pricing.currency)}`,
        `Total: ${money(p.pricing.total, p.pricing.currency)}`,
        p.paired ? `Also in this order: ${p.paired.label} — ${money(p.paired.total, p.pricing.currency)}` : null,
        p.paired ? `Total for both: ${money(p.pricing.total + p.paired.total, p.pricing.currency)}` : null,
        previouslyQuoted ? `Previously quoted: ${previouslyQuoted}` : null,
        p.pricing.authorized != null
          ? `Authorized hold: ${money(p.pricing.authorized, p.pricing.currency)}`
          : null,
      ].filter((line): line is string => Boolean(line))
    : [];

  const text = [
    t.intro,
    "",
    sizeLine,
    `Fillings: ${p.fillingSummary.join(", ") || "—"}`,
    ...(finish
      ? []
      : [
          `Preferences: ${p.preferences.join(", ") || "—"}`,
          `Add-ons: ${p.addons.join(", ") || "—"}`,
        ]),
    ...priceLines,
    "",
    closing,
    "",
    `${ctaLabel}:`,
    url,
    ...cancelLineText(t.cancel_line, url),
  ].join("\n");

  const specRows = buildSpecRows(p);

  const pricingRows = finish
    ? p.pricing
      ? [{ label: "From (before shipping)", value: money(beforeShipping(p.pricing), p.pricing.currency), strong: true }]
      : []
    : p.pricing
    ? [
        ...serviceRows(p.pricing),
        { label: "Subtotal", value: money(p.pricing.subtotal, p.pricing.currency) },
        ...discountRows(p.pricing),
        { label: "Shipping", value: money(p.pricing.shipping, p.pricing.currency) },
        { label: "Tax", value: money(p.pricing.tax, p.pricing.currency) },
        { label: "Total", value: money(p.pricing.total, p.pricing.currency), strong: true },
        ...(p.paired
          ? [
              { label: `Also in this order: ${p.paired.label}`, value: money(p.paired.total, p.pricing.currency) },
              {
                label: "Total for both",
                value: money(p.pricing.total + p.paired.total, p.pricing.currency),
                strong: true,
              },
            ]
          : []),
        ...(previouslyQuoted ? [{ label: "Previously quoted", value: previouslyQuoted }] : []),
        ...(p.pricing.authorized != null
          ? [
              {
                label: "Authorized hold",
                value: money(p.pricing.authorized, p.pricing.currency),
              },
            ]
          : []),
      ]
    : [];

  const html = renderEmailShell({
    title: subject,
    preheader: voice(t.preheader_hold, t.preheader_finish, t.preheader_no_card),
    bodyHtml: `${paragraph(t.intro)}
${infoList(specRows)}
${buildSectionsHtml(p)}
${pricingRows.length > 0 ? infoList(pricingRows) : ""}
${paragraph(closing, { muted: true })}
${cancelLineHtml(copy.cancel_line, values, url)}`,
    cta: { href: url, label: ctaLabel },
  });

  return { subject, text, html };
}

export function renderResultUpdatedEmail(p: {
  origin: string;
  resultId: string;
  accessToken: string | null;
  productType: string;
  size: string | null;
  tier: string | null;
  length: string | null;
  fillingSummary: string[];
  preferences: string[];
  addons: string[];
  pricing: ResultPricing;
  previousTotal: number | null;
}, copy: CopyOf<"updated"> = defaultEmailCopy(RESULT_EMAIL_COPY.updated)): RenderedEmail {
  const name = productName(p.productType);
  const url = statusUrl(p.origin, p.resultId, p.accessToken);
  const { currency, total } = p.pricing;
  const authorized = p.pricing.authorized;
  const hasHold = authorized != null;
  const values = { product_name: name, status_page_link: STATUS_PAGE_LABEL, cancel_link: CANCEL_LABEL };
  const t = filled(copy, values);
  const subject = t.subject;
  const priceChanged = p.previousTotal != null && Math.abs(p.previousTotal - total) >= 0.005;

  const plan =
    total > 0
      ? planCapture(total, authorized ?? 0)
      : ({ kind: "top_up", holdCapture: 0, topUp: total } as const);

  const moneyPanel =
    plan.kind === "capture"
      ? {
          label: "New total",
          amount: money(total, currency),
          caption: `Your card is authorized for ${money(
            authorized!,
            currency,
          )} — we only capture this amount, and only when you accept.`,
        }
      : plan.holdCapture > 0
        ? {
            label: "Balance to pay",
            amount: money(plan.topUp, currency),
            caption: `Your card is authorized for ${money(
              plan.holdCapture,
              currency,
            )} of the ${money(total, currency)} total. The balance is paid at checkout when you accept.`,
          }
        : {
            label: "New total",
            amount: money(total, currency),
            caption: "Nothing has been charged yet — payment confirms your order.",
          };

  const pricingRows = [
    ...serviceRows(p.pricing),
    { label: "Subtotal", value: money(p.pricing.subtotal, currency) },
    ...discountRows(p.pricing),
    { label: "Shipping", value: money(p.pricing.shipping, currency) },
    { label: "Tax", value: money(p.pricing.tax, currency) },
    ...(priceChanged
      ? [{ label: "Previously quoted", value: money(p.previousTotal!, currency) }]
      : []),
    { label: "New total", value: money(total, currency), strong: true },
    ...(hasHold
      ? [{ label: "Authorized hold", value: money(authorized, currency) }]
      : []),
  ];

  const closing = hasHold ? t.closing_hold : t.closing_no_card;
  const ctaLabel = hasHold ? t.button_hold : t.button_no_card;
  const statusLink = { href: url, label: STATUS_PAGE_LABEL };

  const text = [
    t.intro,
    "",
    p.productType === "bolster"
      ? `Length: ${p.length ?? "—"}`
      : `Size: ${p.size ?? "—"} · Tier: ${p.tier ?? "—"}`,
    `Fillings: ${p.fillingSummary.join(", ") || "—"}`,
    `Preferences: ${p.preferences.join(", ") || "—"}`,
    `Add-ons: ${p.addons.join(", ") || "—"}`,
    "",
    ...serviceRows(p.pricing).map((r) => `${r.label}: ${r.value}`),
    `Subtotal: ${money(p.pricing.subtotal, currency)}`,
    ...discountRows(p.pricing).map((r) => `${r.label}: ${r.value}`),
    `Shipping: ${money(p.pricing.shipping, currency)}`,
    `Tax: ${money(p.pricing.tax, currency)}`,
    ...(priceChanged ? [`Previously quoted: ${money(p.previousTotal!, currency)}`] : []),
    `New total: ${money(total, currency)}`,
    ...(hasHold ? [`Authorized hold: ${money(authorized, currency)}`] : []),
    ...(plan.kind === "top_up" && plan.holdCapture > 0
      ? [`Balance to pay at checkout: ${money(plan.topUp, currency)}`]
      : []),
    "",
    moneyPanel.caption,
    "",
    [closing, t.status_line].filter(Boolean).join(" "),
    "",
    `${ctaLabel}:`,
    url,
    ...cancelLineText(t.cancel_line, url),
  ].join("\n");

  const html = renderEmailShell({
    title: subject,
    preheader: priceChanged ? t.preheader_changed : t.preheader_unchanged,
    bodyHtml: `${statusPill("Updated", "warning")}
${paragraph(t.intro, { top: 16 })}
${infoList(buildSpecRows(p))}
${buildSectionsHtml(p)}
${infoList(pricingRows)}
${amountPanel(moneyPanel)}
${paragraphHtml(
      [
        withLink(hasHold ? copy.closing_hold : copy.closing_no_card, values, "status_page_link", statusLink),
        copy.status_line ? withLink(copy.status_line, values, "status_page_link", statusLink) : "",
      ]
        .filter(Boolean)
        .join(" "),
      { muted: true },
    )}
${cancelLineHtml(copy.cancel_line, values, url)}`,
    cta: { href: url, label: ctaLabel },
  });

  return { subject, text, html };
}

export function renderBalanceDueReminderEmail(p: {
  origin: string;
  resultId: string;
  accessToken: string | null;
  productType: string | null;
  amount: number | null;
  currency: string;
  needsFinish?: boolean;
  lastDay?: boolean;
  endsAt?: string | null;
}, copy: CopyOf<"balance_due"> = defaultEmailCopy(RESULT_EMAIL_COPY.balance_due)): RenderedEmail {
  const name = productName(p.productType);
  const url = statusUrl(p.origin, p.resultId, p.accessToken);
  const values = {
    product_name: name,
    status_page_link: STATUS_PAGE_LABEL,
    cancel_link: CANCEL_LABEL,
    ends: p.endsAt ? formatSgDateTime(p.endsAt) : "",
  };
  const t = filled(copy, values);
  const subject = p.lastDay ? t.subject_last_day : t.subject;
  const statusLink = { href: url, label: STATUS_PAGE_LABEL };
  const lastDayText = p.lastDay ? [t.last_day_note, ""] : [];
  const lastDayHtml = p.lastDay ? `${statusPill("Last day", "warning")}\n${paragraph(t.last_day_note, { top: 16 })}\n` : "";

  if (p.needsFinish) {
    const text = [
      ...lastDayText,
      t.intro_finish,
      "",
      t.body_finish,
      "",
      `${t.button_finish}:`,
      url,
      ...cancelLineText(t.cancel_line, url),
    ].join("\n");
    const html = renderEmailShell({
      title: subject,
      preheader: t.preheader_finish,
      bodyHtml: `${lastDayHtml}${statusPill("Choose your finish", "warning")}
${paragraph(t.intro_finish, { top: 16 })}
${paragraphHtml(withLink(copy.body_finish, values, "status_page_link", statusLink), { muted: true })}
${cancelLineHtml(copy.cancel_line, values, url)}`,
      cta: { href: url, label: t.button_finish },
    });
    return { subject, text, html };
  }

  const total = p.amount == null ? null : money(p.amount, p.currency);

  const text = [
    ...lastDayText,
    t.intro_due,
    "",
    ...(total ? [`Total: ${total}`, t.due_note, ""] : []),
    t.body_due,
    "",
    `${t.button_due}:`,
    url,
    ...cancelLineText(t.cancel_line, url),
  ].join("\n");

  const html = renderEmailShell({
    title: subject,
    preheader: t.preheader_due,
    bodyHtml: `${lastDayHtml}${statusPill("Payment due", "warning")}
${paragraph(t.intro_due, { top: 16 })}
${
      total
        ? amountPanel({
            label: "Total",
            amount: total,
            caption: t.due_note,
          })
        : ""
    }
${paragraphHtml(withLink(copy.body_due, values, "status_page_link", statusLink), { muted: true })}
${cancelLineHtml(copy.cancel_line, values, url)}`,
    cta: { href: url, label: t.button_due },
  });

  return { subject, text, html };
}

export function renderResultDeclinedEmail(p: {
  origin: string;
  resultId: string;
  accessToken: string | null;
  productType: string | null;
  releasedAmount: number | null;
  currency: string;
}, copy: CopyOf<"declined"> = defaultEmailCopy(RESULT_EMAIL_COPY.declined)): RenderedEmail {
  const name = productName(p.productType);
  const restartPath = p.productType === "bolster" ? "/mbolster-config" : "/mp-config";
  const restartHref = `${p.origin}${restartPath}`;
  const url = statusUrl(p.origin, p.resultId, p.accessToken);
  const canReorder = p.accessToken != null;
  const released = p.releasedAmount == null ? null : money(p.releasedAmount, p.currency);
  const values = { product_name: name, released_amount: released, restart_link: RESTART_LABEL };
  const t = filled(copy, values);
  const subject = t.subject;

  const moneyLine = released ? t.money_hold : t.money_no_card;

  const text = [
    t.intro,
    "",
    moneyLine,
    "",
    ...(canReorder
      ? [
          t.reorder_note,
          "",
          `${t.button_reorder}:`,
          reorderUrl(url),
          ...(t.restart_line ? ["", t.restart_line, restartHref] : []),
        ]
      : [t.restart_note, "", `${t.button_restart}:`, restartHref]),
  ].join("\n");

  const html = renderEmailShell({
    title: subject,
    preheader: t.preheader,
    bodyHtml: `${statusPill("Cancelled", "neutral")}
${paragraph(t.intro, { top: 16 })}
${paragraph(moneyLine, { muted: true })}
${
      canReorder
        ? `${paragraph(t.reorder_note, { muted: true })}
${
            copy.restart_line
              ? paragraphHtml(withLink(copy.restart_line, values, "restart_link", { href: restartHref, label: RESTART_LABEL }), {
                  muted: true,
                  top: 4,
                })
              : ""
          }`
        : paragraph(t.restart_note, { muted: true })
    }`,
    cta: canReorder
      ? { href: reorderUrl(url), label: t.button_reorder }
      : { href: restartHref, label: t.button_restart },
  });

  return { subject, text, html };
}

export function renderHoldExpiredEmail(p: {
  origin: string;
  resultId: string;
  accessToken: string | null;
  productType: string | null;
  reason?: "unreviewed" | "unpaid";
}, copy: CopyOf<"hold_expired"> = defaultEmailCopy(RESULT_EMAIL_COPY.hold_expired)): RenderedEmail {
  const restartPath = p.productType === "bolster" ? "/mbolster-config" : "/mp-config";
  const restartUrl = `${p.origin}${restartPath}`;
  const url = p.accessToken ? statusUrl(p.origin, p.resultId, p.accessToken) : restartUrl;
  const canReorder = p.reason === "unpaid" && p.accessToken != null;
  const unpaid = p.reason === "unpaid";
  const values = { status_page_link: STATUS_PAGE_LABEL };
  const t = filled(copy, values);

  const subject = unpaid ? t.subject_unpaid : t.subject_unreviewed;
  const lead = unpaid ? t.lead_unpaid : t.lead_unreviewed;
  const closing = canReorder ? t.closing_reorder : unpaid ? t.closing_unpaid : null;

  const text = [
    lead,
    ...(closing ? ["", closing] : []),
    "",
    ...(canReorder
      ? [`${t.button_reorder}:`, reorderUrl(url), "", "Or start from scratch:", restartUrl]
      :
        [`${t.button_restart}:`, restartUrl, "", `Status page: ${url}`]),
  ].join("\n");

  const html = renderEmailShell({
    title: subject,
    preheader: t.preheader,
    bodyHtml: `${statusPill("Hold released", "neutral")}
${paragraph(lead, { top: 16 })}
${closing ? paragraph(closing, { muted: true }) : ""}
${
      copy.status_line
        ? paragraphHtml(withLink(copy.status_line, values, "status_page_link", { href: url, label: STATUS_PAGE_LABEL }), {
            muted: true,
          })
        : ""
    }`,
    cta: canReorder
      ? { href: reorderUrl(url), label: t.button_reorder }
      : { href: restartUrl, label: t.button_restart },
  });

  return { subject, text, html };
}

export function renderPairedMbolsterRemovedEmail(p: {
  origin: string;
  anchorId: string;
  accessToken: string | null;
  anchorReady: boolean;
  amount: number | null;
  currency: string;
}, copy: CopyOf<"paired_mbolster_removed"> = defaultEmailCopy(RESULT_EMAIL_COPY.paired_mbolster_removed)): RenderedEmail {
  const url = statusUrl(p.origin, p.anchorId, p.accessToken);
  const t = filled(copy, {});
  const subject = p.anchorReady ? t.subject_ready : t.subject_waiting;
  const lead = p.anchorReady ? t.lead_ready : t.lead_waiting;
  const total =
    p.anchorReady && p.amount != null ? `Mpillow total: ${money(p.amount, p.currency)}` : null;

  const text = [lead, ...(total ? ["", total] : []), "", `Status page: ${url}`].join("\n");
  const html = renderEmailShell({
    title: subject,
    preheader: p.anchorReady ? t.preheader_ready : t.preheader_waiting,
    bodyHtml: `${paragraph(lead)}
${total ? paragraph(total, { muted: true }) : ""}`,
    cta: { href: url, label: p.anchorReady ? t.button_ready : t.button_waiting },
  });
  return { subject, text, html };
}

export function renderRestockEmail(p: {
  origin: string;
  resultId: string;
  accessToken: string | null;
}, copy: CopyOf<"restocked"> = defaultEmailCopy(RESULT_EMAIL_COPY.restocked)): RenderedEmail {
  const loginUrl = `${p.origin}/account/login`;
  const url = statusUrl(p.origin, p.resultId, p.accessToken);
  const values = { status_page_link: STATUS_PAGE_LABEL };
  const t = filled(copy, values);

  const text = [t.intro, "", t.sign_in, loginUrl, "", `Status page: ${url}`].join("\n");

  const html = renderEmailShell({
    title: t.subject,
    preheader: t.preheader,
    bodyHtml: `${statusPill("Restocked", "success")}
${paragraph(t.intro, { top: 16 })}
${paragraph(t.sign_in, { muted: true })}
${
      copy.status_line
        ? paragraphHtml(withLink(copy.status_line, values, "status_page_link", { href: url, label: STATUS_PAGE_LABEL }), {
            muted: true,
          })
        : ""
    }`,
    cta: { href: loginUrl, label: t.button },
  });

  return { subject: t.subject, text, html };
}
