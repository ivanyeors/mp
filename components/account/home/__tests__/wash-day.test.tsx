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
const { washDayCloses } = await import("@/lib/account-home/care");
const { WashDaySetting } = await import("../wash-day");

const ME = "aaaaaaaa-0000-4000-8000-000000000001";
const OTHER = "aaaaaaaa-0000-4000-8000-000000000002";
const NOW = new Date("2026-12-18T04:00:00Z");

let root: Root | null = null;
let host: HTMLElement;

async function mount(day: 1 | 2 | 3 | 4 | 5 | 6 | 7, now = NOW) {
  vi.setSystemTime(now);
  const closes = washDayCloses(await loadCareHome(supabaseAdmin(), ME, now));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(<WashDaySetting day={day} closes={closes} />));
}

const confirm = () => document.querySelector<HTMLElement>('[role="dialog"]');
const button = (name: string) => [...(confirm()?.querySelectorAll("button") ?? [])].find((b) => b.textContent === name) ?? null;

async function press(el: HTMLElement) {
  await act(async () => {
    el.click();
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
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
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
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
  vi.useRealTimers();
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
    await choose("Sunday");
    expect(chip("Friday").checked).toBe(true);
    expect(chip("Sunday").checked).toBe(false);
    expect(host.querySelector('[role="alert"]')?.textContent).toBe("Please sign in again.");
    expect(h.db.customers!.map((c) => c.wash_day)).toEqual([5, 5]);
  });

  it("ask first when the day chosen would close a wash open now, and save nothing until asked to", async () => {
    h.db.site_settings = [{ key: "points_enabled", value: "true" }];
    await mount(5);
    await choose("Wednesday");
    expect(confirm()?.textContent).toContain("Change your wash day to Wednesday?");
    expect(confirm()?.textContent).toContain(
      "Changing to Wednesday closes the cover sheets due Fri 18 Dec (+2) and the pillow cases due Fri 18 Dec (+4). Already washed? Mark them done first.",
    );
    expect(chip("Friday").checked).toBe(true);
    expect(h.db.customers!.map((c) => c.wash_day)).toEqual([5, 5]);

    await press(button("Keep Friday")!);
    expect(confirm()).toBeNull();
    expect(chip("Friday").checked).toBe(true);
    expect(h.db.customers!.map((c) => c.wash_day)).toEqual([5, 5]);

    await choose("Wednesday");
    await press(button("Change to Wednesday")!);
    expect(confirm()).toBeNull();
    expect(h.db.customers!.map((c) => [c.id, c.wash_day])).toEqual([
      [ME, 3],
      [OTHER, 5],
    ]);
    expect(chip("Wednesday").checked).toBe(true);
    expect(host.querySelector('[role="status"]')?.textContent).toBe("Saved. Every wash now falls on a Wednesday.");
  });

  it("put the keyboard on Keep in the question, with both answers as buttons, and Escape keeps the day", async () => {
    await mount(5);
    await choose("Thursday");
    const dialog = confirm()!;
    expect(dialog.getAttribute("aria-labelledby")).toBe(dialog.querySelector("h2")?.id);
    expect(document.activeElement).toBe(button("Keep Friday"));
    expect([...dialog.querySelectorAll("button")].map((b) => [b.textContent, b.disabled, b.tabIndex])).toEqual([
      ["Keep Friday", false, 0],
      ["Change to Thursday", false, 0],
    ]);
    await act(async () => {
      document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    });
    expect(confirm()).toBeNull();
    expect(chip("Friday").checked).toBe(true);
    expect(h.db.customers!.map((c) => c.wash_day)).toEqual([5, 5]);
  });

  it("name the washes without points when Points is off", async () => {
    await mount(5);
    await choose("Tuesday");
    expect(confirm()?.textContent).toContain("Changing to Tuesday closes the cover sheets due Fri 18 Dec and the pillow cases due Fri 18 Dec.");
    expect(confirm()?.textContent).not.toContain("+");
  });

  it("ask too when nothing is open but a wash ahead this week would close, without asking to mark it done", async () => {
    h.db.site_settings = [{ key: "points_enabled", value: "true" }];
    h.db.care_ticks = [{ customer_id: ME, task: "sheets", due_on: "2026-12-11", pillows: 2 }];
    await mount(5, new Date("2026-12-16T04:00:00Z"));
    await choose("Monday");
    expect(confirm()?.textContent).toContain("Changing to Monday closes the cover sheets due Fri 18 Dec (+2).");
    expect(confirm()?.textContent).not.toContain("Already washed");
    expect(h.db.customers!.map((c) => c.wash_day)).toEqual([5, 5]);
    await press(button("Change to Monday")!);
    expect(h.db.customers!.map((c) => [c.id, c.wash_day])).toEqual([
      [ME, 1],
      [OTHER, 5],
    ]);
  });

  it("refuse a page loaded before the washes changed, say so, and save nothing", async () => {
    h.db.care_ticks = [{ customer_id: ME, task: "sheets", due_on: "2026-12-11", pillows: 2 }];
    await mount(5, new Date("2026-12-17T04:00:00Z"));
    vi.setSystemTime(new Date("2026-12-20T04:00:00Z"));
    await choose("Saturday");
    expect(confirm()).toBeNull();
    expect(host.querySelector('[role="alert"]')?.textContent).toBe("Your washes changed since this page loaded. Please choose again.");
    expect(chip("Friday").checked).toBe(true);
    expect(h.db.customers!.map((c) => c.wash_day)).toEqual([5, 5]);
  });
});

