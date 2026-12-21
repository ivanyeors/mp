import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import type { Permission } from "@/lib/auth/permissions";

const h = vi.hoisted(() => ({
  permissions: new Set<string>(),
  status: "received",
  resolution: "refund",
  paymentReference: "pi_1" as string | null,
}));

function chain(table: string) {
  const data =
    table === "rma_requests"
      ? {
          id: "r1",
          status: h.status,
          resolution: h.resolution,
          reason: "too_firm",
          customer_note: null,
          admin_note: "Checked the seams",
          photo_urls: [],
          tracking_number: null,
          tracking_url: null,
          created_at: "2026-10-20T04:00:00Z",
          orders: {
            id: "o-123",
            order_number: 1042,
            paid_at: "2026-10-01T04:00:00Z",
            payment_method: h.paymentReference ? "stripe" : "cash",
            payment_reference: h.paymentReference,
          },
          customers: { id: "c-456", email: "mei@example.com" },
        }
      : [];
  const q = {
    select: () => q,
    eq: () => q,
    order: () => q,
    maybeSingle: async () => ({ data, error: null }),
    then: (resolve: (v: unknown) => unknown) => resolve({ data, error: null }),
  };
  return q;
}

vi.mock("@/lib/auth/admin", () => ({
  requireAdminPage: vi.fn(async () => ({ permissions: h.permissions, email: "staff@mpillow.com" })),
}));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => ({ from: chain }) }));
vi.mock("../actions", () => ({
  saveAdminNoteForm: vi.fn(),
  approveRmaForm: vi.fn(),
  rejectRmaForm: vi.fn(),
  sendInstructionsForm: vi.fn(),
  markReceivedForm: vi.fn(),
  completeReturnForm: vi.fn(),
  issueRmaRefundForm: vi.fn(),
}));

const { default: RmaDetailPage } = await import("../[id]/page");

const render = async (opts: { status: string; resolution: string; paymentReference?: string | null }, ...keys: Permission[]) => {
  h.status = opts.status;
  h.resolution = opts.resolution;
  h.paymentReference = opts.paymentReference === undefined ? "pi_1" : opts.paymentReference;
  h.permissions = new Set(["returns", "returns-edit", ...keys]);
  return renderToString(await RmaDetailPage({ params: Promise.resolve({ lang: "en-US", id: "r1" }) }));
};

const RECEIVED_REFUND = { status: "received", resolution: "refund" };

describe("Return detail for Returns Edit without Refund money", () => {
  it("offers Issue refund on a received refund return only with Refund money", async () => {
    expect(await render(RECEIVED_REFUND, "returns-refund")).toContain(">Issue refund</button>");
    const html = await render(RECEIVED_REFUND);
    expect(html).not.toContain(">Issue refund</button>");
    expect(html).not.toContain(">Record refund</button>");
    expect(html).not.toContain(">Actions</h2>");
    expect(html).toContain(">Save note</button>");
  });

  it("hides Record refund, and its note, on a return paid outside Stripe", async () => {
    const outside = { ...RECEIVED_REFUND, paymentReference: null };
    expect(await render(outside, "returns-refund")).toContain(">Record refund</button>");
    const html = await render(outside);
    expect(html).not.toContain(">Record refund</button>");
    expect(html).not.toContain("so no money is sent");
  });

  it.each([
    [{ status: "requested", resolution: "refund" }, ["Approve", "Reject return"]],
    [{ status: "approved", resolution: "refund" }, ["Send return instructions"]],
    [{ status: "instructions_sent", resolution: "refund" }, ["Mark received"]],
    [{ status: "received", resolution: "exchange" }, ["Complete return"]],
  ])("keeps the other steps of a %j return", async (rma, writes) => {
    const html = await render(rma);
    for (const w of writes) expect(html, w).toContain(`>${w}</button>`);
    expect(html).not.toContain(">Issue refund</button>");
  });
});
