import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setEmailTransport, type OutgoingEmail } from "@/lib/email";
import { sendPaidOrderEmails } from "@/lib/invoice/receipt";
import { money } from "@/lib/email/format";
import { buildRawMessage } from "@/lib/email/transport";
import { invoiceAttachment, invoiceOf, loadInvoice, renderInvoicePdf } from "@/lib/invoice";
import type { InvoiceOrderItem } from "../model";
import {
  chineseItems,
  chineseOrder,
  fakeAdmin,
  outsideOrder,
  partlyRefundedOrder,
  pdfText,
  pdfUnicodeText,
  refundedOrder,
  shopItems,
  shopOrder,
  staffItems,
  staffOrder,
  tablesFor,
  unpaidOrder,
  type FakeOrder,
} from "./fixtures";

const CASES: Array<[string, FakeOrder, InvoiceOrderItem[]]> = [
  ["a shop Order with a Discount code, points and shipping", shopOrder, shopItems],
  ["a Staff order paid by its Payment link", staffOrder, staffItems],
  ["a Staff order marked paid outside Stripe", outsideOrder, staffItems],
];

const n = Number;

describe("invoiceOf", () => {
  it.each(CASES)("takes the lines, discount, points and total from %s", (_, order, items) => {
    const invoice = invoiceOf(order, items, null)!;
    expect(invoice.number).toBe(order.order_number);
    expect(invoice.lines).toEqual(
      items.map((i) => ({
        title: i.product_title,
        detail: i.variant_title,
        quantity: n(i.quantity),
        unitPrice: n(i.unit_price),
        total: n(i.total_price),
      })),
    );
    expect(invoice.subtotal).toBe(n(order.subtotal));
    expect(invoice.shipping).toBe(n(order.shipping_amount));
    expect(invoice.total).toBe(n(order.total));
    expect((invoice.discount?.amount ?? 0) + (invoice.points?.amount ?? 0)).toBeCloseTo(n(order.discount_amount), 2);
    expect(invoice.points?.count ?? 0).toBe(n(order.points_spent));
    expect(invoice.points?.amount ?? 0).toBe(n(order.points_discount));
    expect(invoice.discount?.code ?? null).toBe(n(order.discount_amount) - n(order.points_discount) > 0 ? order.coupon_code : null);
    expect(invoice.paidAt).toBe(order.paid_at);
  });

  it("splits the shop Order's discount into the code and the points", () => {
    const invoice = invoiceOf(shopOrder, shopItems, null)!;
    expect(invoice.discount).toEqual({ code: "WELCOME10", amount: 28.9 });
    expect(invoice.points).toEqual({ count: 1500, amount: 15 });
  });

  it("says how each was paid", () => {
    expect(invoiceOf(shopOrder, shopItems, null)!.paidHow).toBe("Online payment (Stripe)");
    expect(invoiceOf(outsideOrder, staffItems, null)!.paidHow).toBe("PayNow or bank transfer to our account");
  });

  it("names the Customer, else the recipient", () => {
    expect(invoiceOf(shopOrder, shopItems, { first_name: "Mei Ling", last_name: "Tan" })!.customerName).toBe("Mei Ling Tan");
    expect(invoiceOf(staffOrder, staffItems, null)!.customerName).toBe("Walk In");
  });

  it("makes no invoice for an unpaid Order", () => {
    expect(invoiceOf(unpaidOrder, staffItems, null)).toBeNull();
  });
});

describe("loadInvoice", () => {
  it("refuses an unpaid Order", async () => {
    const loaded = await loadInvoice(fakeAdmin(tablesFor(unpaidOrder, staffItems)), unpaidOrder.id);
    expect(loaded).toEqual({ ok: false, status: 409, error: "This order is not paid, so it has no invoice yet." });
  });

  it("reads the Order, its lines and its Customer", async () => {
    const loaded = await loadInvoice(fakeAdmin(tablesFor(shopOrder, shopItems)), shopOrder.id);
    expect(loaded.ok && loaded.invoice.customerName).toBe("Mei Ling Tan");
    expect(loaded.ok && loaded.invoice.lines).toHaveLength(2);
  });
});

describe("the invoice PDF", () => {
  it.each(CASES)("prints the Order's own figures for %s", async (_, order, items) => {
    const pdf = await renderInvoicePdf(invoiceOf(order, items, { first_name: "Mei Ling", last_name: "Tan" })!);
    if (process.env.INVOICE_OUT && order === shopOrder) writeFileSync(process.env.INVOICE_OUT, pdf);
    const raw = pdf.toString("latin1");
    expect(raw.startsWith("%PDF-")).toBe(true);
    expect(raw.match(/\/Type \/Page\b/g)).toHaveLength(1);
    const text = pdfText(pdf).replace(/\n/g, "");
    const sgd = (v: number | string | null) => money(n(v), "SGD");
    expect(text).toContain("Mpillow");
    expect(text).toContain("Invoice");
    expect(text).not.toMatch(/tax invoice/i);
    expect(text).toContain(order.order_number);
    for (const i of items) {
      expect(text).toContain(`${i.product_title}${i.variant_title ?? ""}${n(i.quantity)}${sgd(i.unit_price)}${sgd(i.total_price)}`);
    }
    expect(text).toContain(`Subtotal${sgd(order.subtotal)}`);
    expect(text).toContain(`Shipping${n(order.shipping_amount) > 0 ? sgd(order.shipping_amount) : "Free"}`);
    expect(text).toContain(`Total${sgd(order.total)}`);
    const discount = n(order.discount_amount) - n(order.points_discount);
    if (discount > 0) expect(text).toContain(`Discount (${order.coupon_code})- ${sgd(discount.toFixed(2))}`);
    else expect(text).not.toContain("Discount");
    if (n(order.points_spent) > 0) {
      expect(text).toContain(`Points used (${n(order.points_spent).toLocaleString("en-SG")})- ${sgd(order.points_discount)}`);
    } else expect(text).not.toContain("Points used");
  }, 30_000);
});

describe("the payment receipt email", () => {
  const sent: OutgoingEmail[] = [];
  const capture = { name: "test", send: async (email: OutgoingEmail) => (sent.push(email), { id: `t${sent.length}` }) };
  afterEach(() => {
    sent.length = 0;
    setEmailTransport(null);
    vi.restoreAllMocks();
  });

  const receiptOrder = { ...shopOrder, customer_id: null, order_items: shopItems.map((i) => ({ ...i, kind: null })) } as never;

  it("carries the invoice PDF; the order confirmation does not", async () => {
    setEmailTransport(capture);
    await sendPaidOrderEmails(shopOrder.id, receiptOrder, fakeAdmin(tablesFor(shopOrder, shopItems)));
    expect(sent.map((e) => [e.subject.includes("eceipt"), e.attachments?.map((a) => a.filename) ?? []])).toEqual([
      [false, []],
      [true, ["Mpillow-invoice-MP-20261212-0007.pdf"]],
    ]);
    expect(sent[1]!.attachments![0]!.content.subarray(0, 5).toString()).toBe("%PDF-");
  }, 30_000);

  it("still goes out when the invoice cannot be made, and says so in the log", async () => {
    setEmailTransport(capture);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const tables = tablesFor(shopOrder, shopItems);
    const admin = fakeAdmin(tables);
    const broken = {
      from: (t: string) => {
        if (t === "order_items") throw new Error("the database went away");
        return admin.from(t);
      },
    } as unknown as typeof admin;
    await sendPaidOrderEmails(shopOrder.id, receiptOrder, broken);
    expect(sent).toHaveLength(2);
    expect(sent[1]!.attachments).toBeUndefined();
    expect(tables.order_emails!.map((e) => e.status)).toEqual(["sent", "sent"]);
    expect(log.mock.calls.some((c) => String(c[0]).includes("Could not render the invoice"))).toBe(true);
  }, 30_000);

  it("returns no attachment for an unpaid Order", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await invoiceAttachment(fakeAdmin(tablesFor(unpaidOrder, staffItems)), unpaidOrder.id)).toEqual([]);
  });
});

describe("Gmail's raw message", () => {
  const email: OutgoingEmail = { to: "a@example.com", from: "b@example.com", subject: "Hi", html: "<p>Hi</p>", text: "Hi" };

  it("wraps an attachment in multipart/mixed", () => {
    const mime = Buffer.from(
      buildRawMessage({ ...email, attachments: [{ filename: "Mpillow-invoice-X.pdf", content: Buffer.from("%PDF-1.3") }] }),
      "base64url",
    ).toString();
    expect(mime).toMatch(/Content-Type: multipart\/mixed; boundary="m_/);
    expect(mime).toContain('Content-Type: application/pdf; name="Mpillow-invoice-X.pdf"');
    expect(mime).toContain(Buffer.from("%PDF-1.3").toString("base64"));
  });

  it("stays multipart/alternative with none", () => {
    const mime = Buffer.from(buildRawMessage(email), "base64url").toString();
    expect(mime).not.toContain("multipart/mixed");
    expect(mime).toContain("multipart/alternative");
  });
});

describe("a refunded Order's invoice", () => {
  it("prints the part refunded and the balance after it", async () => {
    const invoice = invoiceOf(partlyRefundedOrder, shopItems, null)!;
    expect(invoice.total).toBe(253.1);
    expect(invoice.refund).toEqual({ amount: 40, balance: 213.1, full: false });
    const text = pdfText(await renderInvoicePdf(invoice)).replace(/\n/g, "");
    expect(text).toContain(`Total${money(253.1, "SGD")}`);
    expect(text).toContain(`Refunded- ${money(40, "SGD")}`);
    expect(text).toContain(`Balance after refund${money(213.1, "SGD")}`);
  }, 30_000);

  it("says a full refund is in full and leaves nothing", async () => {
    const invoice = invoiceOf(refundedOrder, shopItems, null)!;
    expect(invoice.refund).toEqual({ amount: 253.1, balance: 0, full: true });
    const text = pdfText(await renderInvoicePdf(invoice)).replace(/\n/g, "");
    expect(text).toContain(`Refunded in full- ${money(253.1, "SGD")}`);
    expect(text).toContain(`Balance after refund${money(0, "SGD")}`);
  }, 30_000);

  it("prints no refund lines when nothing was refunded", async () => {
    expect(invoiceOf(shopOrder, shopItems, null)!.refund).toBeNull();
    expect(pdfText(await renderInvoicePdf(invoiceOf(shopOrder, shopItems, null)!))).not.toContain("Refunded");
  }, 30_000);
});

describe("Chinese on the invoice", () => {
  it("embeds the Chinese font and keeps the characters", async () => {
    const invoice = invoiceOf(chineseOrder, chineseItems, { first_name: "美玲", last_name: "陈" })!;
    expect(invoice.customerName).toBe("陈美玲");
    const pdf = await renderInvoicePdf(invoice);
    if (process.env.INVOICE_ZH_OUT) writeFileSync(process.env.INVOICE_ZH_OUT, pdf);
    expect(pdf.toString("latin1")).toMatch(/\/BaseFont \/[A-Z]{6}\+NotoSansSC-Regular/);
    expect(pdfUnicodeText(pdf)).toEqual(expect.arrayContaining(["陈美玲", "定制枕头", "陈美玲的枕套"]));
  }, 30_000);

  it("prints a Traditional name too", async () => {
    const invoice = invoiceOf(chineseOrder, [{ ...chineseItems[0]!, product_title: "國際訂製", variant_title: "麗" }], {
      first_name: "美玲",
      last_name: "陳",
    })!;
    expect(invoice.customerName).toBe("陳美玲");
    const pdf = await renderInvoicePdf(invoice);
    if (process.env.INVOICE_ZH_HANT_OUT) writeFileSync(process.env.INVOICE_ZH_HANT_OUT, pdf);
    expect(pdfUnicodeText(pdf)).toEqual(expect.arrayContaining(["陳美玲", "國際訂製", "麗"]));
  }, 30_000);

  it("still renders a Latin invoice when the Chinese font file is missing, and says so", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const pdf = await renderInvoicePdf(invoiceOf(shopOrder, shopItems, null)!, "/nowhere/NotoSansSC.otf");
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdfText(pdf).replace(/\n/g, "")).toContain(`Total${money(253.1, "SGD")}`);
    expect(pdf.toString("latin1")).not.toContain("NotoSansSC");
    expect(log.mock.calls.some((c) => String(c[0]).includes("Chinese font is missing"))).toBe(true);
    log.mockRestore();
  }, 30_000);

  it("still renders when the Chinese font file cannot be read as a font", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const pdf = await renderInvoicePdf(invoiceOf(shopOrder, shopItems, null)!, join(process.cwd(), "package.json"));
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(log.mock.calls.some((c) => String(c[0]).includes("trying without it"))).toBe(true);
    log.mockRestore();
  }, 30_000);

  it("uses the recipient when there is no Customer name", () => {
    expect(invoiceOf(chineseOrder, chineseItems, null)!.customerName).toBe("陈美玲");
  });
});
