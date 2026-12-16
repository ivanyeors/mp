import { isOutsideStripeMethod, OUTSIDE_STRIPE_METHOD_LABELS } from "@/lib/ecommerce/outside-stripe";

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
};

export type InvoiceCustomer = { first_name: string | null; last_name: string | null } | null;

export type InvoiceLine = { title: string; detail: string | null; quantity: number; unitPrice: number; total: number };

export type Invoice = {
  number: string;
  issuedOn: string;
  customerName: string | null;
  customerEmail: string;
  currency: string;
  lines: InvoiceLine[];
  subtotal: number;
  shipping: number;
  discount: { code: string | null; amount: number } | null;
  points: { count: number; amount: number } | null;
  tax: number;
  total: number;
  paidHow: string;
  paidAt: string;
};

const num = (v: number | string | null | undefined) => Number(v ?? 0);
const cents = (n: number) => Math.round(n * 100) / 100;

export function paidHowLabel(method: string | null): string {
  if (method === "stripe") return "Online payment (Stripe)";
  if (isOutsideStripeMethod(method)) return OUTSIDE_STRIPE_METHOD_LABELS[method];
  return "Paid";
}

function nameOf(customer: InvoiceCustomer, order: InvoiceOrder): string | null {
  const full = [customer?.first_name, customer?.last_name].map((s) => s?.trim()).filter(Boolean).join(" ");
  return full || order.shipping_address?.recipient?.trim() || null;
}

export function invoiceOf(order: InvoiceOrder, items: InvoiceOrderItem[], customer: InvoiceCustomer): Invoice | null {
  if (!order.paid_at) return null;
  const pointsAmount = num(order.points_discount);
  const discountAmount = cents(num(order.discount_amount) - pointsAmount);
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
    })),
    subtotal: num(order.subtotal),
    shipping: num(order.shipping_amount),
    discount: discountAmount > 0 ? { code: order.coupon_code, amount: discountAmount } : null,
    points: num(order.points_spent) > 0 ? { count: num(order.points_spent), amount: pointsAmount } : null,
    tax: num(order.tax_amount),
    total: num(order.total),
    paidHow: paidHowLabel(order.payment_method),
    paidAt: order.paid_at,
  };
}

export const INVOICE_ORDER_COLUMNS =
  "id, order_number, email, currency, subtotal, shipping_amount, tax_amount, discount_amount, points_spent, points_discount, coupon_code, total, paid_at, payment_method, shipping_address, customer_id";

export const INVOICE_ITEM_COLUMNS = "product_title, variant_title, quantity, unit_price, total_price";

export const invoiceFileName = (invoice: Pick<Invoice, "number">) => `Mpillow-invoice-${invoice.number}.pdf`;
