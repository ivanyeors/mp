import { isValidElement, type ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

const h = vi.hoisted(() => ({ db: {} as FakeDb, settled: 0 }));

vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db) };
});
vi.mock("@/lib/commissions/ledger", () => ({
  settleDueCommissions: vi.fn(async () => {
    h.settled += 1;
  }),
}));
vi.mock("@/lib/payout-upload", () => ({ signedImageUrl: async () => null }));

const { PartnerTermsEditor } = await import("@/components/settings/partner-terms-editor");
const { MilestoneRungsEditor } = await import("@/components/partner/milestone-rungs-editor");
const { PartnerSelfPurchaseEditor } = await import("@/components/settings/partner-self-purchase-editor");
const { PartnerPayouts } = await import("../partner-payouts");
const { RecordPayoutToggle } = await import("../record-payout-toggle");

type El = ReactElement<Record<string, unknown>>;
function all(node: unknown): El[] {
  if (Array.isArray(node)) return node.flatMap(all);
  if (!isValidElement<Record<string, unknown>>(node)) return [];
  return [node, ...all(node.props.children)];
}
const ofType = (tree: unknown, type: unknown) => all(tree).filter((el) => el.type === type);
const text = (node: unknown): string =>
  typeof node === "string" || typeof node === "number"
    ? String(node)
    : Array.isArray(node)
      ? node.map(text).join("")
      : isValidElement<{ children?: unknown }>(node)
        ? text(node.props.children)
        : "";
const submits = (tree: unknown) => ofType(tree, "button").filter((b) => b.props.type === "submit").map((b) => text(b));
const liveInputs = (tree: unknown) =>
  [...ofType(tree, "input"), ...ofType(tree, "select")].filter((el) => el.props.type !== "hidden" && !el.props.disabled);

const PARTNER = "00000000-0000-4000-8000-00000000c001";

beforeEach(() => {
  h.settled = 0;
  h.db = {
    partner_users: [{ partner_id: PARTNER, application_status: "approved" }],
    partners: [
      {
        id: PARTNER,
        name: "Clinic",
        type: "partner",
        referral_code: "CLINIC",
        commission_pool: 40,
        customer_discount: true,
        self_purchase_kind: "percent",
        self_purchase_amount: 20,
        self_purchase_unit_cap: 2,
      },
    ],
    milestone_rungs: [{ tier: 1, units_threshold: 5, perk_label: "Free bolster" }],
    commissions: [{ partner_id: PARTNER, commission_amount: 40, status: "released", payout_id: null }],
    partner_payment_details: [],
    partner_payouts: [],
  };
});

describe("Partner commissions without partner-commissions-edit", () => {
  it("terms show what each partner takes, with the fields disabled and no Save or form action", async () => {
    const tree = await PartnerTermsEditor({ canEdit: false });
    expect(text(tree)).toContain("Clinic");
    expect(ofType(tree, "form").map((f) => f.props.action)).toEqual([undefined]);
    expect(submits(tree)).toEqual([]);
    expect(liveInputs(tree)).toEqual([]);
  });

  it("milestone rungs and self-purchase pricing list their rows with no form", async () => {
    const rungs = await MilestoneRungsEditor({ canEdit: false });
    expect(text(rungs)).toContain("Free bolster");
    expect(ofType(rungs, "form")).toEqual([]);
    const pricing = await PartnerSelfPurchaseEditor({ canEdit: false });
    expect(text(pricing)).toContain("20% · cap 2");
    expect(ofType(pricing, "form")).toEqual([]);
  });

  it("Payouts show the released balance with no Record payout", async () => {
    const tree = await PartnerPayouts({ canEdit: false });
    expect(text(tree)).toContain("$40.00");
    expect(ofType(tree, RecordPayoutToggle)).toEqual([]);
    expect(ofType(tree, "form")).toEqual([]);
  });
});

describe("Partner commissions with partner-commissions-edit", () => {
  it("every editor has its form and Save, and Payouts can record a payout", async () => {
    expect(submits(await PartnerTermsEditor({ canEdit: true }))).toEqual(["Save"]);
    expect(submits(await MilestoneRungsEditor({ canEdit: true }))).toEqual(["Save rung"]);
    expect(submits(await PartnerSelfPurchaseEditor({ canEdit: true }))).toEqual(["Save self-purchase rate"]);
    const payouts = await PartnerPayouts({ canEdit: true });
    expect(ofType(payouts, RecordPayoutToggle)).toHaveLength(1);
    expect(submits(payouts)).toEqual(["Record payout"]);
  });
});
