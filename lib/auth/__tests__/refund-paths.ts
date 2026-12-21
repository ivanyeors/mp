import type { Permission } from "@/lib/auth/permissions";

export type StaffRefundPath = {
  readonly id: string;
  readonly what: string;
  readonly edit: Permission;
  readonly refund: Permission;
};

export const STAFF_REFUND_PATHS: readonly StaffRefundPath[] = [
  {
    id: "app/api/shop/orders/[id]/refund/route.ts POST",
    what: "Refund on an Order",
    edit: "orders-edit",
    refund: "orders-refund",
  },
  {
    id: "app/api/shop/orders/[id]/refund-request/route.ts POST",
    what: "Approve refund on a customer's request (Reject sends nothing and takes Edit)",
    edit: "orders-edit",
    refund: "orders-refund",
  },
  {
    id: "app/api/shop/orders/[id]/cancel/route.ts POST",
    what: "Cancel order: a paid Order is refunded in full (an unpaid or free one takes Edit)",
    edit: "orders-edit",
    refund: "orders-refund",
  },
  {
    id: "app/api/shop/orders/[id]/record-refund/route.ts POST",
    what: "Record refund: money sent back outside Stripe",
    edit: "orders-edit",
    refund: "orders-refund",
  },
  {
    id: "app/[lang]/settings/rma/actions.ts issueRmaRefund",
    what: "Issue refund (or Record refund) on a received return",
    edit: "returns-edit",
    refund: "returns-refund",
  },
  {
    id: "app/[lang]/settings/rma/actions.ts issueRmaRefundForm",
    what: "the Return page's Issue refund button",
    edit: "returns-edit",
    refund: "returns-refund",
  },
];

export const ON_ANOTHER_KEY: readonly { readonly id: string; readonly key: Permission; readonly why: string }[] = [
  {
    id: "app/api/settings/readjustments/[id]/route.ts POST",
    key: "appointments-edit",
    why: "Re-adjustment cancel stays on appointments-edit: it refunds by the fixed cancellation rules, and moving it needs a production check that every Appointments role also holds Orders (owner's call)",
  },
];

export const NOT_STAFF: readonly { readonly path: string; readonly why: string }[] = [
  { path: "app/api/account", why: "the customer's own request on their own Order, signed in as the customer" },
  { path: "app/api/stripe/webhook", why: "Stripe tells us about a refund made on Stripe; no Member is acting" },
  { path: "app/api/cron", why: "a scheduled job behind the cron secret; no Member is acting" },
  { path: "app/api/webhooks/whatsapp", why: "the customer cancels their own visit by WhatsApp reply" },
  {
    path: "app/api/webhooks/google-calendar",
    why: "the visit was removed or declined in the shop's Google Calendar; Google decides who can do that, not a role",
  },
];

export const refundPathsIn = (...folders: string[]): string[] =>
  STAFF_REFUND_PATHS.map((p) => p.id).filter((id) => folders.some((f) => id.startsWith(`${f}/`)));
