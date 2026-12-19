// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/supabase/__tests__/fake-admin";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ db: {} as Record<string, Record<string, unknown>[]>, session: null as string | null }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/shop/customer-addresses", () => ({ getCurrentCustomerId: () => Promise.resolve(h.session) }));
vi.mock("@/lib/supabase/server", async () => {
  const { fakeSupabaseAdmin } = await import("@/lib/supabase/__tests__/fake-admin");
  return {
    supabaseAdmin: () => ({
      ...fakeSupabaseAdmin(h.db as FakeDb),
      rpc: (fn: string) => Promise.resolve(fn === "is_partner_customer" ? { data: false, error: null } : { data: null, error: { message: `${fn} is not faked` } }),
    }),
  };
});

const { supabaseAdmin } = await import("@/lib/supabase/server");
const { loadCareHome } = await import("@/lib/account-home/care-load");
const { careCalendarSlot } = await import("../care-calendar");
const { WashDaySetting } = await import("../wash-day");

const ME = "aaaaaaaa-0000-4000-8000-000000000001";
const OTHER = "aaaaaaaa-0000-4000-8000-000000000002";
const NOW = new Date("2026-12-18T04:00:00Z");

let root: Root | null = null;
let host: HTMLElement;

async function mount(day: 1 | 2 | 3 | 4 | 5 | 6 | 7) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(<WashDaySetting day={day} />));
}

const chip = (name: string) => host.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`)!;

async function choose(name: string) {
  await act(async () => {
    chip(name).click();
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

async function stripDates(): Promise<string[]> {
  const care = await loadCareHome(supabaseAdmin(), ME, NOW);
  const doc = new DOMParser().parseFromString(renderToStaticMarkup(<>{careCalendarSlot(care, null, "en-US")}</>), "text/html");
  return [...doc.querySelectorAll('[data-care="strip"] tr[data-task="sheets"] td[data-look] .sr-only')].map((el) => el.textContent!.split(",")[0]!);
}

beforeEach(() => {
  h.session = ME;
  h.db = {
    customers: [
      { id: ME, wash_day: 5 },
      { id: OTHER, wash_day: 5 },
    ],
    customer_purchase_lines: [
      { customer_id: ME, product_type: "pillow", tier: "premium", order_id: "o-1", order_item_id: "i-1", paid_at: "2026-11-14T04:00:00Z" },
    ],
    order_items: [{ id: "i-1", quantity: 2, returned_quantity: 0 }],
    orders: [{ id: "o-1", customer_id: ME, delivered_at: "2026-11-20T04:00:00Z" }],
    care_ticks: [],
    points_ledger: [],
    site_settings: [],
  };
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

describe("the Wash day chips", () => {
  it("offer Monday to Sunday with the saved day chosen", async () => {
    await mount(5);
    const chips = [...host.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    expect(chips.map((c) => c.getAttribute("aria-label"))).toEqual(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]);
    expect(chips.filter((c) => c.checked).map((c) => c.value)).toEqual(["5"]);
    expect(host.textContent).toContain("Every pillow on the account is washed on this day. Pillow cases fall on the third one each month.");
  });

  it("save the day chosen through setWashDay, and the strip's dates move to it", async () => {
    expect(await stripDates()).toEqual(["Fri 27 Nov", "Fri 4 Dec", "Fri 11 Dec", "Fri 18 Dec", "Fri 25 Dec", "Fri 1 Jan", "Fri 8 Jan", "Fri 15 Jan", "Fri 22 Jan"]);
    await mount(5);
    await choose("Sunday");
    expect(h.db.customers!.map((c) => [c.id, c.wash_day])).toEqual([
      [ME, 7],
      [OTHER, 5],
    ]);
    expect(chip("Sunday").checked).toBe(true);
    expect(host.querySelector('[role="status"]')?.textContent).toBe("Saved. Every wash now falls on a Sunday.");
    expect(await stripDates()).toEqual(["Sun 22 Nov", "Sun 29 Nov", "Sun 6 Dec", "Sun 13 Dec", "Sun 20 Dec", "Sun 27 Dec", "Sun 3 Jan", "Sun 10 Jan", "Sun 17 Jan", "Sun 24 Jan"]);
  });

  it("go back to the saved day and say why when the save is refused", async () => {
    h.session = null;
    await mount(5);
    await choose("Monday");
    expect(chip("Friday").checked).toBe(true);
    expect(chip("Monday").checked).toBe(false);
    expect(host.querySelector('[role="alert"]')?.textContent).toBe("Please sign in again.");
    expect(h.db.customers!.map((c) => c.wash_day)).toEqual([5, 5]);
  });
});
