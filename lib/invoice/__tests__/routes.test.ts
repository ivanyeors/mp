import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";
import type { OutgoingEmail } from "@/lib/email";
import { setEmailTransport } from "@/lib/email";
import { resetRateLimits } from "@/lib/rate-limit";
import { partlyRefundedOrder, shopItems, shopOrder, staffItems, tablesFor, unpaidOrder, type Tables } from "./fixtures";

const h = vi.hoisted(() => ({
  denied: false,
  permission: "",
  tables: null as unknown as Tables,
  audit: vi.fn(),
}));

vi.mock("@/lib/auth/admin", () => ({
  requireAdmin: async (permission: string) => {
    h.permission = permission;
    return h.denied ? NextResponse.json({ error: "Forbidden" }, { status: 403 }) : null;
  },
  getAdminContext: async () => ({ userId: "user-1", email: "staff@mpillow.test", memberId: "m-1" }),
}));
vi.mock("@/lib/auth/audit", () => ({ recordAdminAction: h.audit }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeAdmin: make } = await import("./fixtures");
  return { supabaseAdmin: () => make(h.tables) };
});

const staffRoute = await import("@/app/api/shop/orders/[id]/invoice/route");
const tokenRoute = await import("@/app/api/pay/[token]/invoice/route");

const TOKEN = "5a1e5a1e-0000-4000-8000-0000000f0009";
const withLink = (tables: Tables, orderId: string): Tables =>
  ({ ...tables, order_payment_links: [{ order_id: orderId, token: TOKEN, expires_at: "2026-12-20T00:00:00.000Z" }] }) as Tables;
const idOf = (id: string) => ({ params: Promise.resolve({ id }) });
const tokenOf = (token: string) => ({ params: Promise.resolve({ token }) });

const sent: OutgoingEmail[] = [];

beforeEach(() => {
  resetRateLimits();
  h.denied = false;
  h.audit.mockReset();
  sent.length = 0;
  setEmailTransport({ name: "test", send: async (e: OutgoingEmail) => (sent.push(e), { id: "t1" }) });
});

describe("Staff invoice route", () => {
  it("returns a paid Order's invoice as a PDF to Staff with the orders permission", async () => {
    h.tables = tablesFor(shopOrder, shopItems);
    const res = await staffRoute.GET(new Request("https://x.test"), idOf(shopOrder.id));
    expect(h.permission).toBe("orders");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(Buffer.from(await res.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
  }, 30_000);

  it("refuses an unpaid Order", async () => {
    h.tables = tablesFor(unpaidOrder, staffItems);
    const res = await staffRoute.GET(new Request("https://x.test"), idOf(unpaidOrder.id));
    expect(res.status).toBe(409);
  });

  it("refuses someone without the permission", async () => {
    h.denied = true;
    h.tables = tablesFor(shopOrder, shopItems);
    expect((await staffRoute.GET(new Request("https://x.test"), idOf(shopOrder.id))).status).toBe(403);
    expect((await staffRoute.POST(new Request("https://x.test", { method: "POST" }), idOf(shopOrder.id))).status).toBe(403);
    expect(sent).toHaveLength(0);
  });

  it("Send invoice emails the receipt with the PDF to the Order's email and writes the Audit Log", async () => {
    h.tables = tablesFor(shopOrder, shopItems);
    const res = await staffRoute.POST(new Request("https://x.test", { method: "POST" }), idOf(shopOrder.id));
    expect(await res.json()).toEqual({ ok: true, sent_to: shopOrder.email });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe(shopOrder.email);
    expect(sent[0]!.attachments?.map((a) => a.filename)).toEqual(["Mpillow-invoice-MP-20261212-0007.pdf"]);
    expect(h.audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "order.invoice_send", entityType: "order", entityId: shopOrder.id, after: { sent_to: shopOrder.email } }),
    );
  }, 30_000);

  it("Send invoice refuses an unpaid Order and sends nothing", async () => {
    h.tables = tablesFor(unpaidOrder, staffItems);
    const res = await staffRoute.POST(new Request("https://x.test", { method: "POST" }), idOf(unpaidOrder.id));
    expect(res.status).toBe(409);
    expect(sent).toHaveLength(0);
    expect(h.audit).not.toHaveBeenCalled();
  });
});

describe("pay page invoice route", () => {
  it("returns the invoice once the Order is paid", async () => {
    h.tables = withLink(tablesFor(shopOrder, shopItems), shopOrder.id);
    const res = await tokenRoute.GET(new Request("https://x.test"), tokenOf(TOKEN));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
  }, 30_000);

  it("refuses while the Order is unpaid", async () => {
    h.tables = withLink(tablesFor(unpaidOrder, staffItems), unpaidOrder.id);
    expect((await tokenRoute.GET(new Request("https://x.test"), tokenOf(TOKEN))).status).toBe(409);
  });

  it("knows no other token", async () => {
    h.tables = withLink(tablesFor(shopOrder, shopItems), shopOrder.id);
    expect((await tokenRoute.GET(new Request("https://x.test"), tokenOf("5a1e5a1e-0000-4000-8000-0000000f0000"))).status).toBe(404);
    expect((await tokenRoute.GET(new Request("https://x.test"), tokenOf("not-a-token"))).status).toBe(404);
  });
});

describe("Send invoice twice in a row", () => {
  it("sends one email and refuses the second press", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.tables = tablesFor(shopOrder, shopItems);
    const press = () => staffRoute.POST(new Request("https://x.test", { method: "POST" }), idOf(shopOrder.id));
    const first = await press();
    const second = await press();
    expect(first.status).toBe(200);
    expect(second.status).toBe(429);
    expect(await second.json()).toEqual({ error: "This invoice was just sent. Wait a minute before sending it again." });
    expect(sent).toHaveLength(1);
    expect(h.audit).toHaveBeenCalledTimes(1);
  }, 30_000);

  it("does not hold back another Order", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const a = tablesFor(shopOrder, shopItems);
    const b = tablesFor(partlyRefundedOrder, shopItems);
    h.tables = { ...a, orders: [...a.orders, ...b.orders], order_items: [...a.order_items, ...b.order_items] };
    await staffRoute.POST(new Request("https://x.test", { method: "POST" }), idOf(shopOrder.id));
    const other = await staffRoute.POST(new Request("https://x.test", { method: "POST" }), idOf(partlyRefundedOrder.id));
    expect(other.status).toBe(200);
    expect(sent).toHaveLength(2);
  }, 30_000);
});
