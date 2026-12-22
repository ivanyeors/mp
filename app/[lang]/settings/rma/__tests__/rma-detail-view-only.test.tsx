import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import type { Permission } from "@/lib/auth/permissions";

const h = vi.hoisted(() => ({ permissions: new Set<string>(), status: "requested", resolution: "refund" }));

function chain(table: string) {
  const data =
    table === "rma_requests"
      ? {
          id: "r1",
          status: h.status,
          resolution: h.resolution,
          reason: "too_firm",
          customer_note: null,
          admin_note: "Called the customer",
          photo_urls: [],
          tracking_number: null,
          tracking_url: null,
          created_at: "2026-10-20T04:00:00Z",
          orders: { id: "o-123", order_number: 1042, paid_at: null, payment_method: null, payment_reference: "pi_1" },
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
  requireAdminPage: vi.fn(async () => ({ permissions: h.permissions, email: "owner@mpillow.com" })),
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

const render = async (status: string, resolution: string, ...keys: Permission[]) => {
  h.status = status;
  h.resolution = resolution;
  h.permissions = new Set(["returns", ...keys]);
  return renderToString(await RmaDetailPage({ params: Promise.resolve({ lang: "en-US", id: "r1" }) }));
};

const CASES: [string, string, string[]][] = [
  ["requested", "refund", ["Approve", "Reject return", "Save note"]],
  ["approved", "exchange", ["Send return instructions", "Save note"]],
  ["received", "refund", ["Issue refund", "Save note"]],
  ["received", "exchange", ["Complete return", "Save note"]],
];

describe("Return detail for a role with Returns and not Returns Edit", () => {
  it.each(CASES)("a %s %s return offers its writes to returns-edit and Refund money", async (status, resolution, writes) => {
    const html = await render(status, resolution, "returns-edit", "returns-refund");
    for (const w of writes) expect(html, w).toContain(`>${w}</button>`);
    expect(html).toContain("<form");
  });

  it.each(CASES)("a %s %s return shows no write to returns alone", async (status, resolution, writes) => {
    const html = await render(status, resolution);
    for (const w of writes) expect(html, w).not.toContain(`>${w}</button>`);
    expect(html).not.toContain("<form");
    expect(html).not.toContain("<button");
    expect(html).toContain("Called the customer");
    expect(html).toContain("readOnly");
  });
});
