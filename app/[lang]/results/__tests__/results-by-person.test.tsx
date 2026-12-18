// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

type Row = Record<string, unknown>;

const BEN = "00000000-0000-4000-8000-0000000be001";
const ADA = "00000000-0000-4000-8000-0000000ada01";
const BEN_EMAIL = "ben@example.test";
const SIEW_LAN = "00000000-0000-4000-8000-0000005ee001";
const KAI = "00000000-0000-4000-8000-0000005ee002";
const OWN = "00000000-0000-4000-b500-000000000001";
const SIEW_LANS = "00000000-0000-4000-b500-000000000002";
const KAIS = "00000000-0000-4000-b500-000000000003";
const PADDED = "00000000-0000-4000-b500-000000000004";
const ADAS = "00000000-0000-4000-b500-000000000005";

const h = vi.hoisted(() => ({ db: {} as FakeDb }));

vi.mock("@/lib/auth/user", () => ({ getAuthUser: async () => ({ id: "auth-ben", email: BEN_EMAIL }) }));
vi.mock("@/lib/auth/customer-identity", () => ({
  linkCustomerToAuthUser: async () => ({ id: BEN, email: BEN_EMAIL }),
}));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return { supabaseAdmin: () => fakeSupabaseAdmin(h.db) };
});
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));

const { default: ResultsPage } = await import("../page");
const { default: AccountResultsPage } = await import("../../account/results/page");

const result = (over: Row): Row => ({
  status: null,
  product_type: "pillow",
  suggested_size: "M",
  suggested_tier: "premium",
  suggested_length: null,
  assigned_size: null,
  assigned_tier: null,
  assigned_length: null,
  source: "manual",
  customer_id: BEN,
  customer_email: BEN_EMAIL,
  data: {},
  ...over,
});

const photo = (responseId: string, view: string, screening: string): Row => ({
  response_id: responseId,
  view,
  screening_status: screening,
  updated_at: "2026-12-17T02:00:00.000Z",
});

beforeEach(() => {
  h.db = {
    customer_sleepers: [
      { id: SIEW_LAN, customer_id: BEN, name: "Siew Lan", created_at: "2026-12-01T00:00:00.000Z" },
      { id: KAI, customer_id: BEN, name: "Kai", created_at: "2026-12-02T00:00:00.000Z" },
    ],
    mp_config_responses: [
      result({ id: OWN, status: "assigned", data: { name: "Ben Ong" }, created_at: "2026-12-16T00:00:00.000Z" }),
      result({
        id: SIEW_LANS,
        data: { name: "Siew Lan Ong", pillowFor: "other", sleeperId: SIEW_LAN, pillowForBy: "staff" },
        created_at: "2026-12-15T00:00:00.000Z",
      }),
      result({
        id: KAIS,
        status: "held",
        product_type: "bolster",
        suggested_length: "short",
        customer_id: null,
        data: { name: "Kai Ong", pillowFor: "other", sleeperId: KAI },
        source: "online_purchase",
        created_at: "2026-12-14T00:00:00.000Z",
      }),
    ],
    mp_config_response_photos: [
      photo(SIEW_LANS, "front", "passed"),
      photo(SIEW_LANS, "side", "passed"),
      photo(OWN, "front", "unchecked"),
    ],
  };
});

async function renderPage(): Promise<HTMLElement> {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(await ResultsPage({ params: Promise.resolve({ lang: "en-sg" }) }));
  return host;
}

const sections = (host: HTMLElement) =>
  [...host.querySelectorAll("section")].map((s) => ({
    heading: s.querySelector("h2")?.textContent,
    results: [...s.querySelectorAll("[data-result]")].map((r) => r.getAttribute("data-result")),
  }));

const photoSources = (host: HTMLElement, resultId: string) =>
  [...host.querySelectorAll(`[data-result="${resultId}"] img`)].map((img) => img.getAttribute("src"));

const listed = (host: HTMLElement) => [...host.querySelectorAll("[data-result]")].map((r) => r.getAttribute("data-result"));

describe("Results on the account, by person", () => {
  it("shows a Result linked to the account with a sleeperId under that Sleeper's name, after the holder's", async () => {
    const host = await renderPage();
    expect(sections(host)).toEqual([
      { heading: "For you", results: [OWN] },
      { heading: "For Kai", results: [KAIS] },
      { heading: "For Siew Lan", results: [SIEW_LANS] },
    ]);
    expect(host.querySelector(`[data-result="${SIEW_LANS}"]`)!.textContent).toContain("Not finished");
    expect(host.querySelector(`[data-result="${KAIS}"]`)!.textContent).toContain("Pending review");
    expect(host.querySelector(`[data-result="${OWN}"]`)!.textContent).toContain("Ready for your decision");
  });

  it("shows a linked Sleeper's photos, and once unlinked neither the Result nor its photos", async () => {
    const linked = await renderPage();
    expect(photoSources(linked, SIEW_LANS)).toEqual([
      `/api/account/results/${SIEW_LANS}/sizing-photos/front?v=2026-12-17T02%3A00%3A00.000Z`,
      `/api/account/results/${SIEW_LANS}/sizing-photos/side?v=2026-12-17T02%3A00%3A00.000Z`,
    ]);
    expect(photoSources(linked, OWN)).toEqual([]);

    const row = h.db.mp_config_responses!.find((r) => r.id === SIEW_LANS)!;
    Object.assign(row, { customer_id: null, customer_email: "siewlan@example.test" });

    const unlinked = await renderPage();
    expect(unlinked.innerHTML).not.toContain(SIEW_LANS);
    expect(sections(unlinked).map((s) => s.heading)).toEqual(["For you", "For Kai"]);
  });

  it("finds a Result with no account by its email in any case or padding", async () => {
    h.db.mp_config_responses!.push(
      result({ id: PADDED, customer_id: null, customer_email: "  BEN@Example.TEST ", created_at: "2026-12-13T00:00:00.000Z" }),
    );
    expect(listed(await renderPage())).toContain(PADDED);
  });

  it("leaves out a Result on another account that still carries the holder's email", async () => {
    h.db.mp_config_responses!.push(
      result({ id: ADAS, customer_id: ADA, customer_email: BEN_EMAIL, created_at: "2026-12-17T00:00:00.000Z" }),
    );
    h.db.mp_config_response_photos!.push(photo(ADAS, "front", "passed"));
    const host = await renderPage();
    expect(host.innerHTML).not.toContain(ADAS);
    expect(listed(host)).toEqual([OWN, KAIS, SIEW_LANS]);
  });

  it("shows the latest 50 Results and says older ones are not shown", async () => {
    const day = (n: number) => new Date(Date.UTC(2026, 9, 1) + n * 3_600_000).toISOString();
    h.db.mp_config_responses = Array.from({ length: 52 }, (_, n) =>
      result({ id: `00000000-0000-4000-b600-${String(n).padStart(12, "0")}`, created_at: day(n) }),
    );
    const host = await renderPage();
    expect(listed(host)).toHaveLength(50);
    expect(listed(host)).not.toContain("00000000-0000-4000-b600-000000000000");
    expect(listed(host)).not.toContain("00000000-0000-4000-b600-000000000001");
    expect(host.textContent).toContain("Showing your latest 50 results.");

    h.db.mp_config_responses = h.db.mp_config_responses.slice(0, 50);
    expect((await renderPage()).textContent).not.toContain("Showing your latest");
  });

  it("is where /account/results goes", async () => {
    await expect(AccountResultsPage({ params: Promise.resolve({ lang: "en-sg" }) })).rejects.toThrow(
      "REDIRECT /en-sg/results",
    );
  });
});
