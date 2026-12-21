import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  permissions: new Set<string>(),
  lookup: vi.fn(async (): Promise<string | null> => "c-456"),
  props: null as unknown,
}));

vi.mock("@/lib/auth/admin", () => ({
  requireAdminPage: vi.fn(async () => ({ permissions: h.permissions, email: "owner@mpillow.com" })),
}));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => ({}) }));
vi.mock("@/lib/crm/customer-link", () => ({ customerIdForResult: h.lookup }));
vi.mock("@/lib/results/admin/response-detail", () => ({
  loadMpConfigResponseDetail: vi.fn(async () => ({
    status: 200,
    body: {
      ok: true,
      response: { id: "r1", status: "accepted", customer_id: null, customer_email: "mei@example.com" },
      order_number: null,
      order: null,
      suggestion: { recommended: null },
    },
  })),
}));
vi.mock("@/lib/results/admin/detail-prep", () => ({
  canAssignResult: () => false,
  canEditFillingMix: () => false,
  loadFillingItems: vi.fn(),
  loadResultAssignPrep: vi.fn(),
}));
vi.mock("@/lib/results/admin/filling-mix", () => ({
  loadResultFillingMix: vi.fn(async () => ({ ok: false, error: "not under test" })),
}));
vi.mock("../[id]/result-detail-client", () => ({
  default: (props: unknown) => {
    h.props = props;
    return null;
  },
}));

const { default: ResultDetailRoute } = await import("../[id]/page");

const open = async (...keys: string[]) => {
  h.permissions = new Set(["results", ...keys]);
  const el = await ResultDetailRoute({ params: Promise.resolve({ lang: "en-US", id: "r1" }) });
  return (el as { props: { initialData: { customerId: string | null; canEdit: boolean; canEditCustomer?: boolean } } }).props
    .initialData;
};

beforeEach(() => {
  h.lookup.mockClear();
  h.lookup.mockImplementation(async () => "c-456");
});

describe("Result page: Open customer", () => {
  it("resolves the Customer for a role holding customers", async () => {
    expect((await open("customers")).customerId).toBe("c-456");
    expect(h.lookup).toHaveBeenCalledWith({}, expect.objectContaining({ customer_email: "mei@example.com" }));
  });

  it("does not look for one without customers", async () => {
    expect((await open()).customerId).toBeNull();
    expect(h.lookup).not.toHaveBeenCalled();
  });

  it("renders the page without the link when the lookup fails", async () => {
    h.lookup.mockImplementation(async () => {
      throw new Error("network");
    });
    expect((await open("customers")).customerId).toBeNull();
  });
});

describe("Result page: canEdit follows Results Edit", () => {
  it("is read-only for Results alone, even with Customers Edit", async () => {
    const data = await open("customers", "customers-edit");
    expect(data.canEdit).toBe(false);
    expect(data.canEditCustomer).toBe(false);
  });

  it("can edit with Results Edit, and link a customer only with Customers Edit too", async () => {
    expect((await open("results-edit")).canEdit).toBe(true);
    expect((await open("results-edit", "customers")).canEditCustomer).toBe(false);
    expect((await open("results-edit", "customers", "customers-edit")).canEditCustomer).toBe(true);
  });
});
