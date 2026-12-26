// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { byLabel, click, settle, until } from "@/components/block-editor/__tests__/dom";

const h = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "c1" }),
  usePathname: () => "/en-sg/settings/customers/c1",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));
vi.mock("sonner", () => ({ toast: { success: h.success, error: h.error, info: vi.fn() } }));

const { CustomerDetailClient } = await import("../customer-detail-client");

const customer = { id: "c1", email: "ana@x.test", first_name: "Ana", last_name: "Tan", tags: [], total_orders: 0, total_spent: 0, created_at: "2026-12-01T00:00:00Z" };

let root: Root;
let posted: Record<string, unknown>[];
let answer: () => { status: number; body: unknown };

const respond = ({ status, body }: { status: number; body: unknown }) =>
  Promise.resolve({ ok: status < 400, status, json: async () => body });

const fill = (label: string, value: string) => {
  const input = [...document.querySelectorAll<HTMLElement>('[role="dialog"] label')]
    .find((l) => l.textContent!.replace(" (optional)", "") === label)!
    .parentElement!.querySelector("input")!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const press = (el: HTMLElement, key: string) =>
  act(async () => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });

async function typeCountry(name: string) {
  await press(document.getElementById("new-address-country")!, name[0]!);
  const search = await until(() => document.querySelector<HTMLInputElement>('[aria-label="Search country"]'));
  expect(search.value).toBe(name[0]);
  expect([document.activeElement, search.selectionStart, search.selectionEnd]).toEqual([search, 1, 1]);
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(search, name);
    search.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await press(search, "Enter");
}

async function addAddress(more: () => void | Promise<void> = () => {}) {
  if (!byLabel("Add address")) await click([...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Addresses"))!);
  await click(await until(() => byLabel("Add address")));
  await until(() => document.querySelector('[role="dialog"]'));
  fill("Recipient", "Ana Tan");
  fill("Address line 1", "1 Test Road");
  fill("City", "Singapore");
  fill("Postal code", "123456");
  await more();
  const save = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((b) => b.textContent === "Add address")!;
  expect(save.disabled).toBe(false);
  await click(save);
  await settle();
}

beforeEach(async () => {
  posted = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      if (init?.method !== "POST" || !String(url).endsWith("/customers/c1/addresses")) return new Promise(() => {});
      posted.push(JSON.parse(String(init.body)));
      return respond(answer());
    }),
  );
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root.render(
      <CustomerDetailClient
        initialData={{ customer: { ok: true, row: customer as never }, notes: [], addresses: [] }}
        canEdit
        viewer={{} as never}
      />,
    ),
  );
});

afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("Staff add an address on the Customer page", () => {
  it("sends a country code without anyone typing one, and lists the saved address", async () => {
    answer = () => ({ status: 200, body: { ok: true, row: { ...posted[0], id: "a1", is_default: false, created_at: "2026-12-26T00:00:00Z" } } });
    await addAddress();
    expect(posted).toEqual([expect.objectContaining({ country: "SG", line1: "1 Test Road" })]);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.body.textContent).toContain("1 Test Road");
    expect(document.body.textContent).not.toContain("No saved addresses.");
  });

  it("says why a save was refused and keeps what was typed", async () => {
    answer = () => ({ status: 400, body: { error: { formErrors: [], fieldErrors: { country: ["Use a 2-letter country code"] } } } });
    await addAddress();
    expect(h.error).toHaveBeenCalledWith("country: Use a 2-letter country code");
    expect(h.success).not.toHaveBeenCalled();
    const typed = [...document.querySelectorAll<HTMLInputElement>('[role="dialog"] input')].map((i) => i.value);
    expect(typed).toContain("1 Test Road");
  });

  const saved = () => ({ status: 200, body: { ok: true, row: { ...posted[0], id: "a1", is_default: false, created_at: "2026-12-26T00:00:00Z" } } });

  it("lets Staff type the country, and gives a local phone number that country's code", async () => {
    answer = saved;
    await addAddress(async () => {
      await typeCountry("malay");
      fill("Phone", "012-345 6789");
      expect(document.querySelector('[data-phone-country="MY"]')?.textContent).toContain("+60");
    });
    expect(posted).toEqual([expect.objectContaining({ country: "MY", phone: "+60123456789" })]);
  });

  it("does not send a phone number that can't be one", async () => {
    answer = saved;
    await addAddress(() => fill("Phone", "12"));
    expect(posted).toEqual([]);
    expect(h.error).toHaveBeenCalledWith(expect.stringContaining("phone number"));
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });
});
