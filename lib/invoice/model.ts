import {
  FREE_ORDER_LABEL,
  FREE_ORDER_METHOD,
  isOutsideStripeMethod,
  OUTSIDE_STRIPE_METHOD_LABELS,
} from "@/lib/ecommerce/outside-stripe";

export type InvoiceOrder = {
  id: string;
  order_number: string;
  email: string;
  currency: string | null;
  subtotal: number | string;
  shipping_amount: number | string;
  tax_amount: number | string;
  discount_amount: number | string;
  points_spent: number | string | null;
  points_discount: number | string | null;
  coupon_code: string | null;
  total: number | string;
  amount_refunded: number | string | null;
  status: string;
  paid_at: string | null;
  payment_method: string | null;
  shipping_address: { recipient?: string | null } | null;
};

export type InvoiceOrderItem = {
  product_title: string;
  variant_title: string | null;
  quantity: number | string;
  unit_price: number | string;
  total_price: number | string;
  discount_amount?: number | string | null;
};

export type InvoiceCustomer = { first_name: string | null; last_name: string | null } | null;

export type InvoiceLine = {
  title: string;
  detail: string | null;
  quantity: number;
  unitPrice: number;
  total: number;
  discount: number;
};

export type Invoice = {
  number: string;
  issuedOn: string;
  customerName: string | null;
  customerEmail: string;
  currency: string;
  lines: InvoiceLine[];
  subtotal: number;
  shipping: number;
  lineDiscount: number | null;
  discount: { code: string | null; amount: number } | null;
  points: { count: number; amount: number } | null;
  tax: number;
  total: number;
  refund: { amount: number; balance: number; full: boolean } | null;
  paidHow: string;
  paidAt: string;
};

const num = (v: number | string | null | undefined) => Number(v ?? 0);
const cents = (n: number) => Math.round(n * 100) / 100;

export function paidHowLabel(method: string | null): string {
  if (method === "stripe") return "Online payment (Stripe)";
  if (isOutsideStripeMethod(method)) return OUTSIDE_STRIPE_METHOD_LABELS[method];
  if (method === FREE_ORDER_METHOD) return FREE_ORDER_LABEL;
  return "Paid";
}

const HAN = /^\p{Script=Han}+$/u;

function nameOf(customer: InvoiceCustomer, order: InvoiceOrder): string | null {
  const first = customer?.first_name?.trim() ?? "";
  const last = customer?.last_name?.trim() ?? "";
  const full = HAN.test(first) && HAN.test(last) ? `${last}${first}` : [first, last].filter(Boolean).join(" ");
  return full || order.shipping_address?.recipient?.trim() || null;
}

export function invoiceOf(order: InvoiceOrder, items: InvoiceOrderItem[], customer: InvoiceCustomer): Invoice | null {
  if (!order.paid_at) return null;
  const pointsAmount = num(order.points_discount);
  const lineDiscount = cents(items.reduce((t, i) => t + num(i.discount_amount), 0));
  const discountAmount = cents(num(order.discount_amount) - pointsAmount - lineDiscount);
  const refunded = num(order.amount_refunded);
  return {
    number: order.order_number,
    issuedOn: order.paid_at,
    customerName: nameOf(customer, order),
    customerEmail: order.email,
    currency: order.currency || "SGD",
    lines: items.map((i) => ({
      title: i.product_title,
      detail: i.variant_title,
      quantity: num(i.quantity),
      unitPrice: num(i.unit_price),
      total: num(i.total_price),
      discount: num(i.discount_amount),
    })),
    subtotal: num(order.subtotal),
    shipping: num(order.shipping_amount),
    lineDiscount: lineDiscount > 0 ? lineDiscount : null,
    discount: discountAmount > 0 ? { code: order.coupon_code, amount: discountAmount } : null,
    points: num(order.points_spent) > 0 ? { count: num(order.points_spent), amount: pointsAmount } : null,
    tax: num(order.tax_amount),
    total: num(order.total),
    refund:
      refunded > 0
        ? { amount: refunded, balance: cents(num(order.total) - refunded), full: order.status === "refunded" }
        : null,
    paidHow: paidHowLabel(order.payment_method),
    paidAt: order.paid_at,
  };
}

export const INVOICE_ORDER_COLUMNS =
  "id, order_number, email, currency, subtotal, shipping_amount, tax_amount, discount_amount, points_spent, points_discount, coupon_code, total, amount_refunded, status, paid_at, payment_method, shipping_address, customer_id";

export const INVOICE_ITEM_COLUMNS = "product_title, variant_title, quantity, unit_price, total_price, discount_amount";

export const invoiceFileName = (invoice: Pick<Invoice, "number">) => `Mpillow-invoice-${invoice.number}.pdf`;
