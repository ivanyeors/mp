import { inflateSync } from "node:zlib";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { InvoiceOrder, InvoiceOrderItem } from "../model";

export type FakeOrder = InvoiceOrder & { customer_id: string | null };

export const shopOrder: FakeOrder = {
  id: "order-shop",
  order_number: "MP-20261212-0007",
  email: "mei.ling@example.com",
  currency: "SGD",
  subtotal: "289.00",
  shipping_amount: "8.00",
  tax_amount: "0",
  discount_amount: "43.90",
  points_spent: 1500,
  points_discount: "15.00",
  coupon_code: "WELCOME10",
  total: "253.10",
  amount_refunded: "0",
  status: "confirmed",
  paid_at: "2026-12-12T06:41:00.000Z",
  payment_method: "stripe",
  shipping_address: { recipient: "Mei Ling Tan" },
  customer_id: "cust-1",
};

export const shopItems: InvoiceOrderItem[] = [
  { product_title: "Mpillow Premium", variant_title: "Size M · Type-12", quantity: 1, unit_price: "249.00", total_price: "249.00" },
  { product_title: "Pillow case", variant_title: "Navy", quantity: 2, unit_price: "20.00", total_price: "40.00" },
];

export const staffOrder: FakeOrder = {
  ...shopOrder,
  id: "order-staff",
  order_number: "MP-20261214-0011",
  email: "walk.in@example.com",
  subtotal: 418,
  shipping_amount: 0,
  discount_amount: 0,
  points_spent: 0,
  points_discount: 0,
  coupon_code: null,
  total: 418,
  paid_at: "2026-12-14T03:05:00.000Z",
  payment_method: "stripe",
  shipping_address: { recipient: "Walk In" },
  customer_id: null,
};

export const staffItems: InvoiceOrderItem[] = [
  { product_title: "Mpillow Premium", variant_title: "Custom build", quantity: 1, unit_price: 329, total_price: 329 },
  { product_title: "Mbolster", variant_title: "Custom build", quantity: 1, unit_price: 69, total_price: 69 },
  { product_title: "Fitting service", variant_title: null, quantity: 1, unit_price: 20, total_price: 20 },
];

export const outsideOrder: FakeOrder = {
  ...staffOrder,
  id: "order-outside",
  order_number: "MP-20261215-0002",
  discount_amount: "41.80",
  points_discount: 0,
  coupon_code: "STAFF10",
  total: "376.20",
  paid_at: "2026-12-15T09:30:00.000Z",
  payment_method: "bank_transfer",
};

export const unpaidOrder: FakeOrder = { ...staffOrder, id: "order-unpaid", order_number: "MP-20261216-0003", paid_at: null, payment_method: null };

export const partlyRefundedOrder: FakeOrder = { ...shopOrder, id: "order-part", amount_refunded: "40.00", status: "partially_refunded" };

export const refundedOrder: FakeOrder = { ...shopOrder, id: "order-full", amount_refunded: "253.10", status: "refunded" };

export const chineseOrder: FakeOrder = { ...staffOrder, id: "order-zh", subtotal: 329, total: 329, shipping_address: { recipient: "陈美玲" } };

export const chineseItems: InvoiceOrderItem[] = [
  { product_title: "Mpillow Premium 定制枕头", variant_title: "陈美玲的枕套", quantity: 1, unit_price: 329, total_price: 329 },
];

export type Tables = {
  orders: Array<Record<string, unknown>>;
  order_items: Array<Record<string, unknown> & { order_id: string }>;
  customers: Array<Record<string, unknown>>;
  order_emails?: Array<Record<string, unknown>>;
  order_payment_links?: Array<Record<string, unknown>>;
  admin_audit_log?: Array<Record<string, unknown>>;
  rate_limit_hits?: Array<Record<string, unknown>>;
  failInsertsInto?: string[];
};

const RATE_LIMIT_KEY = ["bucket", "key", "window_start"];

export function fakeAdmin(tables: Tables): SupabaseClient {
  const from = (table: Exclude<keyof Tables, "failInsertsInto">) => {
    const filters: Array<[string, unknown]> = [];
    const within: Array<[string, unknown[]]> = [];
    let sort: { column: string; ascending: boolean } | null = null;
    let cap = Infinity;
    const list = () => ((tables[table] ??= []) as Array<Record<string, unknown>>);
    let rows = () => {
      const found = list().filter((r) => filters.every(([k, v]) => r[k] === v) && within.every(([k, vs]) => vs.includes(r[k])));
      if (sort) {
        const { column, ascending } = sort;
        found.sort((x, y) => (String(x[column]) < String(y[column]) ? -1 : 1) * (ascending ? 1 : -1));
      }
      return found.slice(0, cap);
    };
    let write: "update" | "delete" | null = null;
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => {
        filters.push([k, v]);
        return q;
      },
      order: (column: string, opts?: { ascending?: boolean }) => {
        if (column !== "created_at" || table === "admin_audit_log") sort = { column, ascending: opts?.ascending ?? true };
        return q;
      },
      limit: (n: number) => {
        cap = n;
        return q;
      },
      maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
      single: async () => ({ data: rows()[0] ?? null, error: rows()[0] ? null : { message: "not found" } }),
      in: (k: string, vs: unknown[]) => {
        within.push([k, vs]);
        return q;
      },
      insert: async (input: Record<string, unknown> | Array<Record<string, unknown>>) => {
        if (tables.failInsertsInto?.includes(table)) return { error: { code: "XX000", message: `${table} is down` } };
        const added = Array.isArray(input) ? input : [input];
        const clash = table === "rate_limit_hits" && added.some((row) => list().some((r) => RATE_LIMIT_KEY.every((k) => r[k] === row[k])));
        if (clash) return { error: { code: "23505", message: "duplicate key value violates unique constraint" } };
        for (const row of added) list().push({ id: `${table}-${list().length + 1}`, created_at: new Date().toISOString(), ...row });
        return { error: null };
      },
      delete: () => {
        write = "delete";
        return q;
      },
      upsert: (row: Record<string, unknown>) => {
        const exists = list().some((r) => r.order_id === row.order_id && r.template === row.template);
        const added = exists ? [] : [{ ...row, id: `claim-${list().length + 1}` }];
        list().push(...added);
        rows = () => added;
        return q;
      },
      update: (patch: Record<string, unknown>) => {
        write = "update";
        return {
          eq: async (k: string, v: unknown) => {
            for (const r of list()) if (r[k] === v) Object.assign(r, patch);
            return { error: null };
          },
        };
      },
      then: (resolve: (v: unknown) => unknown) => {
        if (write === "delete") {
          const gone = new Set(rows());
          tables[table] = list().filter((r) => !gone.has(r)) as never;
          return resolve({ error: null });
        }
        return resolve(write === "update" ? { error: null } : { data: rows(), error: null });
      },
    };
    return q;
  };
  return { from } as unknown as SupabaseClient;
}

export function tablesFor(order: FakeOrder, items: InvoiceOrderItem[]): Tables {
  return {
    orders: [{ ...order, order_items: items.map((i) => ({ ...i, kind: null })) }],
    order_items: items.map((i) => ({ ...i, order_id: order.id })),
    customers: [{ id: "cust-1", first_name: "Mei Ling", last_name: "Tan" }],
    order_emails: [],
    admin_audit_log: [],
    rate_limit_hits: [],
  };
}

function streams(pdf: Buffer): string[] {
  const raw = pdf.toString("latin1");
  const chunks: string[] = [];
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    const start = m.index + m[0].length;
    const body = pdf.subarray(start, raw.indexOf("endstream", start));
    try {
      chunks.push(inflateSync(body).toString("latin1"));
    } catch {
      chunks.push(body.toString("latin1"));
    }
  }
  return chunks;
}

const runs = (content: string) =>
  [...content.matchAll(/\[((?:<[0-9a-fA-F]*>|[^\]])*)\]\s*TJ/g)].map((tj) => [...tj[1].matchAll(/<([0-9a-fA-F]*)>/g)].map((h) => h[1]).join(""));

export function pdfText(pdf: Buffer): string {
  return streams(pdf)
    .flatMap(runs)
    .map((hex) => Buffer.from(hex, "hex").toString("latin1"))
    .join("\n");
}

export function pdfUnicodeText(pdf: Buffer): string[] {
  const all = streams(pdf);
  const map = new Map<string, string>();
  for (const cmap of all.filter((c) => c.includes("beginbfchar") || c.includes("beginbfrange"))) {
    for (const [, gid, uni] of cmap.matchAll(/<([0-9a-fA-F]{4})>\s*<([0-9a-fA-F]+)>/g)) {
      map.set(gid.toLowerCase(), Buffer.from(uni, "hex").swap16().toString("utf16le"));
    }
    for (const [, lo, hi, body] of cmap.matchAll(/<([0-9a-fA-F]{4})>\s*<([0-9a-fA-F]{4})>\s*\[([^\]]*)\]/g)) {
      const values = [...body.matchAll(/<([0-9a-fA-F]+)>/g)].map((v) => Buffer.from(v[1], "hex").swap16().toString("utf16le"));
      for (let g = parseInt(lo, 16), i = 0; g <= parseInt(hi, 16); g++, i++) map.set(g.toString(16).padStart(4, "0"), values[i] ?? "");
    }
  }
  return all.flatMap(runs).flatMap((hex) => {
    if (hex.length % 4) return [];
    const codes = hex.toLowerCase().match(/.{4}/g) ?? [];
    return codes.every((c) => map.has(c)) ? [codes.map((c) => map.get(c)).join("")] : [];
  });
}

export function pdfPages(pdf: Buffer): string[] {
  return streams(pdf)
    .map((content) => runs(content).map((hex) => Buffer.from(hex, "hex").toString("latin1")).join(""))
    .filter((text) => text.length > 0);
}

export const manyItems = (count: number): InvoiceOrderItem[] =>
  Array.from({ length: count }, (_, i) => ({
    product_title: `Line ${i + 1}`,
    variant_title: i % 2 ? "Custom build" : null,
    quantity: 1,
    unit_price: 10,
    total_price: 10,
  }));
