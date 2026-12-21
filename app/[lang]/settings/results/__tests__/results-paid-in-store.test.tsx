// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { click, settle, typeField } from "@/components/block-editor/__tests__/dom";
import { PAID_IN_STORE_REFUSAL, paidInStoreReason } from "@/lib/results/paid-in-store-rules";

const h = vi.hoisted(() => ({ push: vi.fn(), toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg/settings/results",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: h.push, replace: () => {}, refresh: () => {} }),
}));
vi.mock("sonner", () => ({ toast: h.toast }));
vi.mock("@/components/admin/assist-link-card", () => ({ AssistLinkCard: () => null }));
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: () => null,
  DropdownMenuContent: ({ children }: { children: ReactNode }) => <div data-row-menu>{children}</div>,
  DropdownMenuItem: ({ children, onSelect, disabled }: { children: ReactNode; onSelect?: () => void; disabled?: boolean }) => (
    <button type="button" data-menu-item disabled={disabled} onClick={() => onSelect?.()}>
      {children}
    </button>
  ),
  DropdownMenuLabel: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DropdownMenuSeparator: () => null,
}));
vi.mock("@/components/ui/tabs", () => ({
  Tabs: ({ children, onValueChange }: { children: ReactNode; onValueChange: (v: string) => void }) => (
    <div
      onClick={(e) => {
        const v = (e.target as HTMLElement).closest("[data-tab]")?.getAttribute("data-tab");
        if (v) onValueChange(v);
      }}
    >
      {children}
    </div>
  ),
  TabsList: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  TabsTrigger: ({ children, value }: { children: ReactNode; value: string }) => (
    <button type="button" data-tab={value}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? <div data-dialog>{children}</div> : null),
  DialogContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DialogHeader: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DialogFooter: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
  DialogDescription: ({ children }: { children: ReactNode }) => <p>{children}</p>,
}));
vi.mock("@/components/ui/select", async () => {
  const React = await vi.importActual<typeof import("react")>("react");
  const Pick = React.createContext<((v: string) => void) | null>(null);
  return {
    Select: ({ children, onValueChange }: { children: ReactNode; onValueChange?: (v: string) => void }) => (
      <Pick.Provider value={onValueChange ?? null}>
        <div data-select>{children}</div>
      </Pick.Provider>
    ),
    SelectTrigger: () => null,
    SelectValue: () => null,
    SelectContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    SelectGroupLabel: () => null,
    SelectItem: ({ children, value, disabled }: { children: ReactNode; value: string; disabled?: boolean }) => {
      const pick = React.useContext(Pick);
      return (
        <button type="button" data-option={value} disabled={disabled} onClick={() => pick?.(value)}>
          {children}
        </button>
      );
    },
  };
});
vi.mock("@/components/ui/checkbox", () => ({
  Checkbox: ({ checked, onCheckedChange, ...rest }: { checked: boolean; onCheckedChange: (v: boolean) => void }) => (
    <input type="checkbox" checked={checked} onChange={(e) => onCheckedChange(e.target.checked)} {...rest} />
  ),
}));

const { default: ResultsPage } = await import("../results-client");

const id = (n: number) => `00000000-0000-4000-8000-0000000f${String(n).padStart(4, "0")}`;
const JORGE_ID = "00000000-0000-4000-8000-0000000c0001";
const JORGE = { id: JORGE_ID, email: "jorge@example.com", first_name: "Jorge", last_name: "Lim", phone: "+6591234567", lifecycle_stage: "lead" };
const MADE_AT = "2026-12-02T06:30:00.000Z";

const row = (n: number, extra: Record<string, unknown> = {}) => ({
  id: id(n),
  data: { name: "Walk in" },
  is_final: false,
  measured_by_type: "by_user",
  measured_by_staff_id: null,
  status: null,
  source: "manual",
  product_type: "pillow",
  paired_build_id: null,
  payment_intent_id: null,
  authorized_amount: null,
  customer_id: null,
  customer_email: null,
  created_at: MADE_AT,
  updated_at: MADE_AT,
  order_id: null,
  order: null,
  dropped_marketing: { state: "no_email" },
  ...extra,
});
const didNotPay = (n: number, extra: Record<string, unknown> = {}) =>
  row(n, {
    status: "held",
    assigned_at: "2026-12-02T06:45:00.000Z",
    assigned_size: "M",
    assigned_tier: "premium",
    customer_email: "ada@example.com",
    dropped_marketing: { state: "no_consent" },
    ...extra,
  });
const BUILT = { suggested_size: "M", suggested_tier: "premium" };
const savedNotBought = (n: number, extra: Record<string, unknown> = {}) =>
  row(n, { status: "held", source: "online_customization", data: { name: "Jorge" }, ...BUILT, ...extra });
const cardStep = (n: number, extra: Record<string, unknown> = {}) =>
  row(n, { status: "held", source: "online_purchase", authorized_amount: 510, customer_email: "ada@example.com", ...BUILT, ...extra });
const ranOut = (n: number, extra: Record<string, unknown> = {}) => cardStep(n, { status: "expired", ...extra });
const declined = (n: number, extra: Record<string, unknown> = {}) =>
  row(n, { status: "declined", source: "online_purchase", payment_intent_id: `pi_${n}`, customer_email: "ada@example.com", ...BUILT, ...extra });
const cancelled = (n: number, extra: Record<string, unknown> = {}) =>
  row(n, { status: "cancelled", source: "online_purchase", customer_email: "ada@example.com", data: { name: "Cancelled walk in" }, ...BUILT, ...extra });

const QUOTE = {
  ok: true,
  reason: "did_not_pay",
  total: 436,
  currency: "SGD",
  email: "ada@example.com",
  datedAt: MADE_AT,
  studios: [
    { id: "studio-1", name: "Tanjong Pagar studio", address: "1 Road" },
    { id: "studio-2", name: "Jurong studio", address: "2 Road" },
  ],
  studioId: "studio-2",
};

type Call = { url: string; method: string; body: Record<string, unknown> | null };
type Answer = { status: number; body: unknown };
let calls: Call[];
let quoteAnswer: Answer;
let recordAnswer: Answer;
let linkAnswer: Answer | null;

const answer = ({ status, body }: Answer) => ({ ok: status < 400, status, json: async () => body });

beforeEach(() => {
  calls = [];
  quoteAnswer = { status: 200, body: QUOTE };
  recordAnswer = { status: 200, body: { ok: true, orderId: "o-1", orderNumber: "MP-1042", total: 436, warnings: [] } };
  linkAnswer = null;
  for (const fn of Object.values(h.toast)) fn.mockReset();
  h.push.mockReset();
  vi.stubGlobal(
    "fetch",
    vi.fn((input: string, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
      calls.push({ url, method, body });
      if (url.startsWith("/api/shop/customers?")) return Promise.resolve(answer({ status: 200, body: { ok: true, rows: [JORGE] } }));
      if (/^\/api\/shop\/customers\/[^/]+\/sleepers$/.test(url)) {
        return Promise.resolve(answer({ status: 200, body: { ok: true, holder: "Jorge Lim", sleepers: [] } }));
      }
      if (url.startsWith("/api/staff-orders/stripe-payments?")) {
        return Promise.resolve(answer({ status: 200, body: { ok: true, payments: [] } }));
      }
      if (/^\/api\/results\/[^/]+\/paid-in-store$/.test(url)) {
        return Promise.resolve(answer(method === "POST" ? recordAnswer : quoteAnswer));
      }
      if (/^\/api\/results\/[^/]+\/customer$/.test(url)) {
        return Promise.resolve(
          answer(
            linkAnswer ?? {
              status: 200,
              body: {
                ok: true,
                customerId: JORGE_ID,
                created: false,
                email: "jorge@example.com",
                marketingEmail: "not_subscribed",
                resultIds: [url.split("/")[3]],
              },
            },
          ),
        );
      }
      return new Promise(() => {});
    }),
  );
});

let root: Root | null = null;
let host: HTMLElement;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  vi.unstubAllGlobals();
});

const mount = async (rows: unknown[], opts: { canMarkPaid?: boolean; tab?: string } = {}) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <ResultsPage canEdit
        initialData={{
          responses: { ok: true, rows: rows as never, locations: [], count: rows.length, limit: 200, offset: 0 },
          staff: { ok: true, rows: [] },
        }}
        canLinkCustomers
        canNamePillows
        canMarkPaid={opts.canMarkPaid ?? true}
      />,
    ),
  );
  await act(async () => (host.querySelector(`[data-tab="${opts.tab ?? "dropped"}"]`) as HTMLElement).click());
};

const menuItems = (text: string) =>
  [...host.querySelectorAll("[data-row-menu] [data-menu-item]")].filter((b) => b.textContent?.trim() === text) as HTMLButtonElement[];
const recordItems = () => menuItems("Record in-store payment…");
const dialog = () => host.querySelector("[data-dialog]") as HTMLElement | null;
const inDialog = (text: string) =>
  [...(dialog()?.querySelectorAll("button") ?? [])].find((b) => b.textContent?.trim() === text) as HTMLButtonElement | undefined;
const option = (value: string) => dialog()!.querySelector<HTMLButtonElement>(`[data-option="${value}"]`)!;
const box = (label: string) =>
  [...dialog()!.querySelectorAll("label")].find((l) => l.textContent?.includes(label))!.querySelector<HTMLInputElement>("input")!;
const records = () => calls.filter((c) => c.url.endsWith("/paid-in-store") && c.method === "POST");
const quotes = () => calls.filter((c) => c.url.endsWith("/paid-in-store") && c.method === "GET");
const links = () => calls.filter((c) => c.url.endsWith("/customer") && c.method === "POST");
const reloaded = () => calls.some((c) => c.url === "/api/results/queue-counts" || c.url.startsWith("/api/mp-config/responses"));
const table = () => host.querySelector("tbody")!.textContent ?? "";

async function pickJorge() {
  typeField(dialog()!.querySelector<HTMLInputElement>("#order-customer-search")!, "jorge");
  await settle(400);
  await settle();
  const listed = [...dialog()!.querySelectorAll<HTMLButtonElement>('ul[aria-label="Customers"] button')];
  await click(listed.find((b) => b.textContent?.includes("jorge@example.com"))!);
  await settle();
}

describe("the sample rows read the reasons these tests are about", () => {
  it("Did not pay, Saved, not bought, Declined, Cancelled, and a Draft that is not recordable until finished", () => {
    expect(paidInStoreReason(didNotPay(1))).toBe("did_not_pay");
    expect(paidInStoreReason(savedNotBought(2))).toBe("saved_not_bought");
    expect(paidInStoreReason(row(3))).toBeNull();
    expect(paidInStoreReason(declined(4))).toBe("declined");
    expect(paidInStoreReason(cancelled(7))).toBe("cancelled");
    expect(paidInStoreReason(cardStep(5))).toBe("card_step");
    expect(paidInStoreReason(ranOut(6))).toBe("hold_expired");
  });
});

describe("Record in-store payment… on the Results row menu", () => {
  it("is offered on Did not pay and Saved, not bought with an email, to Staff with Orders", async () => {
    await mount([didNotPay(1), savedNotBought(2, { customer_email: "jo@example.com" })]);
    expect(recordItems().length).toBeGreaterThanOrEqual(2);
  });

  it("is offered on Left at the card step, but not once its card arrived, nor on a Partner-assisted one", async () => {
    await mount([cardStep(8)]);
    expect(table()).toContain("Left at the card step");
    expect(recordItems().length).toBeGreaterThan(0);
    act(() => root?.unmount());
    root = null;
    host.remove();

    await mount([cardStep(9, { payment_intent_id: "pi_9" })]);
    expect(recordItems()).toHaveLength(0);
    act(() => root?.unmount());
    root = null;
    host.remove();

    await mount([cardStep(10, { attribution_source: "assist" })]);
    expect(table()).toContain("Left at the card step");
    expect(recordItems()).toHaveLength(0);
  });

  it("is offered on Hold expired with or without a card hold: the server asks Stripe whether that hold was released", async () => {
    await mount([ranOut(11)]);
    expect(table()).toContain("Hold expired");
    expect(recordItems().length).toBeGreaterThan(0);
    act(() => root?.unmount());
    root = null;
    host.remove();

    await mount([ranOut(12, { payment_intent_id: "pi_12" })]);
    expect(table()).toContain("Hold expired");
    expect(recordItems().length).toBeGreaterThan(0);
  });

  it("is offered on Cancelled and Declined (owner, 2026-12-20: every Dropped Result)", async () => {
    await mount([cancelled(13)]);
    expect(table()).toContain("Cancelled");
    expect(recordItems().length).toBeGreaterThan(0);
    act(() => root?.unmount());
    root = null;
    host.remove();

    await mount([declined(14)]);
    expect(table()).toContain("Declined");
    expect(recordItems().length).toBeGreaterThan(0);
  });

  it("is not offered on a Cancelled one with no build to price, or an Assisted or Partner-assisted Cancelled one", async () => {
    await mount([
      cancelled(15, { suggested_size: null, suggested_tier: null }),
      cancelled(16, { source: "staff_assisted" }),
      cancelled(17, { attribution_source: "assist" }),
    ]);
    expect(table()).toContain("Cancelled");
    expect(recordItems()).toHaveLength(0);
  });

  it("is not offered without the Orders permission", async () => {
    await mount([didNotPay(1)], { canMarkPaid: false });
    expect(table()).toContain("Walk in");
    expect(recordItems()).toHaveLength(0);
  });

  it("is not offered on a Draft, or on one with no customer yet: Link customer… is", async () => {
    await mount([row(3), savedNotBought(5), row(4)]);
    expect(menuItems("Link customer…").length).toBeGreaterThanOrEqual(3);
    expect(recordItems()).toHaveLength(0);
  });

  it("is not offered on an Assisted Did not pay, which its customer pays from the finish page", async () => {
    await mount([didNotPay(7, { source: "staff_assisted" })]);
    expect(table()).toContain("Walk in");
    expect(recordItems()).toHaveLength(0);
  });

  it("is offered on an archived Did not pay", async () => {
    await mount([didNotPay(6, { archived_at: "2026-12-10T02:00:00Z" })], { tab: "archived" });
    expect(recordItems().length).toBeGreaterThan(0);
  });

  it("prices it, starts on the Result's studio, and records what Staff picked, then reloads the list", async () => {
    await mount([didNotPay(1)]);
    await click(recordItems()[0]!);
    await settle();
    expect(quotes().map((c) => c.url)).toEqual([`/api/results/${id(1)}/paid-in-store`]);
    const text = dialog()!.textContent ?? "";
    expect(text).toContain("ada@example.com");
    expect(text).toContain("436");
    expect(text).toContain("Dated 2 Dec 2026, when the customisation was made.");
    expect(text).toContain("Self-collect at Jurong studio");
    expect(inDialog("Record payment")!.disabled).toBe(true);

    await click(option("studio-1"));
    await click(option("outside:cash"));
    typeField(dialog()!.querySelector<HTMLInputElement>("#record-paid-paid-note")!, "Receipt 0042");
    expect(dialog()!.textContent).toContain("Self-collect at Tanjong Pagar studio");
    expect(inDialog("Record payment")!.disabled).toBe(false);
    await click(inDialog("Record payment")!);
    await settle();

    expect(records()).toEqual([
      {
        url: `/api/results/${id(1)}/paid-in-store`,
        method: "POST",
        body: { studioId: "studio-1", paid: { kind: "outside", method: "cash", note: "Receipt 0042" }, sendReceipt: true, total: 436 },
      },
    ]);
    expect(dialog()).toBeNull();
    expect(h.toast.success).toHaveBeenCalledWith("Order #MP-1042 recorded as paid.", expect.anything());
    expect(reloaded()).toBe(true);
  });

  it("Don't email a receipt sends sendReceipt false", async () => {
    await mount([didNotPay(1)]);
    await click(recordItems()[0]!);
    await settle();
    await click(option("outside:bank_transfer"));
    await act(async () => box("Don't email a receipt").click());
    expect(dialog()!.textContent).toContain("ada@example.com gets neither the order confirmation nor the receipt.");
    await click(inDialog("Record payment")!);
    await settle();
    expect(records()[0]!.body).toMatchObject({ sendReceipt: false, paid: { kind: "outside", method: "bank_transfer" } });
  });

  it("a refusal that made nothing stays in the popup and reloads nothing", async () => {
    recordAnswer = { status: 409, body: { error: "This customisation already has an order." } };
    await mount([didNotPay(1)]);
    await click(recordItems()[0]!);
    await settle();
    await click(option("outside:cash"));
    await click(inDialog("Record payment")!);
    await settle();
    expect(dialog()!.querySelector('[role="alert"]')?.textContent).toContain("already has an order");
    expect(reloaded()).toBe(false);
    expect(h.toast.success).not.toHaveBeenCalled();
  });

  it("an Order made and not marked paid closes the popup, says so, and reloads", async () => {
    const error = "Order MP-1042 was made but not marked paid: down Open it and press Mark as paid.";
    recordAnswer = { status: 500, body: { ok: false, error, orderId: "o-1", orderNumber: "MP-1042" } };
    await mount([didNotPay(1)]);
    await click(recordItems()[0]!);
    await settle();
    await click(option("outside:cash"));
    await click(inDialog("Record payment")!);
    await settle();
    expect(dialog()).toBeNull();
    expect(h.toast.error).toHaveBeenCalledWith(error, expect.objectContaining({ action: expect.objectContaining({ label: "Open order" }) }));
    expect(reloaded()).toBe(true);
  });

  it("a quote that is refused says why and cannot be recorded", async () => {
    quoteAnswer = { status: 400, body: { error: "This build can't be priced (no fillings), so it can't be recorded as paid." } };
    await mount([didNotPay(1)]);
    await click(recordItems()[0]!);
    await settle();
    expect(dialog()!.querySelector('[role="alert"]')?.textContent).toContain("can't be priced");
    expect(inDialog("Record payment")!.disabled).toBe(true);
  });
});

describe("They paid in store in the Link customer popup", () => {
  const noRecordLine = () => dialog()!.querySelector("[data-no-record]")?.textContent ?? null;
  const linkConfirm = async (rows: unknown[], opts: { canMarkPaid?: boolean } = {}) => {
    if (root) {
      act(() => root?.unmount());
      root = null;
      host.remove();
    }
    await mount(rows, opts);
    await click(menuItems("Link customer…")[0]!);
    await pickJorge();
  };

  it("is not offered without the Orders permission, or on a Result that can't be paid, and says why in one line", async () => {
    await linkConfirm([savedNotBought(1)], { canMarkPaid: false });
    expect(dialog()!.textContent).not.toContain("They paid in store");
    expect(noRecordLine()).toBe(`Can't record an in-store payment here: ${PAID_IN_STORE_REFUSAL.noOrdersPermission}`);

    await linkConfirm([row(2)]);
    expect(dialog()!.textContent).toContain("Link Jorge Lim to this Result?");
    expect(dialog()!.textContent).not.toContain("They paid in store");
    expect(noRecordLine()).toBe(`Can't record an in-store payment here: ${PAID_IN_STORE_REFUSAL.finishFirst}`);
  });

  it.each([
    ["an Assisted one", () => cancelled(3, { source: "staff_assisted", customer_email: null }), PAID_IN_STORE_REFUSAL.assisted],
    ["an Assist link Draft", () => row(9, { source: "staff_assisted" }), PAID_IN_STORE_REFUSAL.assisted],
    ["a Partner-assisted Draft", () => row(10, { attribution_source: "assist" }), PAID_IN_STORE_REFUSAL.partner],
    ["a Partner-assisted one", () => cancelled(4, { attribution_source: "assist", customer_email: null }), PAID_IN_STORE_REFUSAL.partner],
    ["one with no build to price", () => cancelled(5, { suggested_size: null, suggested_tier: null, customer_email: null }), PAID_IN_STORE_REFUSAL.noBuild],
    ["one whose balance was paid online", () => ranOut(6, { topup_paid_at: MADE_AT, customer_email: null }), PAID_IN_STORE_REFUSAL.balancePaidAndEnded],
  ])("on %s, the confirm step says why there is no box", async (_why, make, says) => {
    await linkConfirm([make()]);
    expect(dialog()!.textContent).not.toContain("They paid in store");
    expect(noRecordLine()).toBe(`Can't record an in-store payment here: ${says}`);
    expect(inDialog("Link customer")).toBeDefined();
  });

  it("on a Cancelled one, offers the box and no reason line, and records after linking", async () => {
    await linkConfirm([cancelled(7, { customer_email: null })]);
    expect(noRecordLine()).toBeNull();
    await act(async () => box("They paid in store").click());
    await settle();
    expect(quotes()).toHaveLength(1);
    await click(option("outside:cash"));
    await click(inDialog("Link and record payment")!);
    await settle();
    expect(calls.filter((c) => c.method === "POST").map((c) => c.url)).toEqual([
      `/api/results/${id(7)}/customer`,
      `/api/results/${id(7)}/paid-in-store`,
    ]);
  });

  it("on a Cancelled one whose card is still held, the quote's refusal shows and nothing can be recorded", async () => {
    quoteAnswer = { status: 409, body: { error: "A card is still held: release that hold in Stripe first, then record the payment." } };
    await linkConfirm([cancelled(8, { payment_intent_id: "pi_8", customer_email: null })]);
    await act(async () => box("They paid in store").click());
    await settle();
    expect(dialog()!.querySelector('[role="alert"]')?.textContent).toContain("A card is still held");
    expect(inDialog("Link and record payment")!.disabled).toBe(true);
  });

  it("ticked, prices it, then links first and records second, with the receipt going to the picked email", async () => {
    await mount([savedNotBought(1)]);
    await click(menuItems("Link customer…")[0]!);
    await pickJorge();
    expect(quotes()).toHaveLength(0);
    expect(inDialog("Link customer")).toBeDefined();

    await act(async () => box("They paid in store").click());
    await settle();
    expect(quotes()).toHaveLength(1);
    expect(dialog()!.textContent).toContain("The order confirmation and receipt go to jorge@example.com.");
    expect(inDialog("Link and record payment")!.disabled).toBe(true);

    await click(option("outside:cash"));
    await click(inDialog("Link and record payment")!);
    await settle();

    expect(calls.filter((c) => c.method === "POST").map((c) => c.url)).toEqual([
      `/api/results/${id(1)}/customer`,
      `/api/results/${id(1)}/paid-in-store`,
    ]);
    expect(records()[0]!.body).toEqual({ studioId: "studio-2", paid: { kind: "outside", method: "cash" }, sendReceipt: true, total: 436 });
    expect(dialog()).toBeNull();
    expect(h.toast.success).toHaveBeenCalledWith("Linked to Jorge Lim. Order #MP-1042 recorded as paid.", expect.anything());
    expect(reloaded()).toBe(true);
  });

  it("records nothing when the link is refused", async () => {
    linkAnswer = { status: 409, body: { error: "This Result changed. Reload." } };
    await mount([savedNotBought(1)]);
    await click(menuItems("Link customer…")[0]!);
    await pickJorge();
    await act(async () => box("They paid in store").click());
    await settle();
    await click(option("outside:cash"));
    await click(inDialog("Link and record payment")!);
    await settle();
    expect(links()).toHaveLength(1);
    expect(records()).toHaveLength(0);
    expect(dialog()!.querySelector('[role="alert"]')?.textContent).toContain("This Result changed");
  });

  it("a refused record keeps the link and says the payment wasn't recorded", async () => {
    recordAnswer = { status: 400, body: { error: "Pick one of our studios with an address." } };
    await mount([savedNotBought(1)]);
    await click(menuItems("Link customer…")[0]!);
    await pickJorge();
    await act(async () => box("They paid in store").click());
    await settle();
    await click(option("outside:cash"));
    await click(inDialog("Link and record payment")!);
    await settle();
    expect(records()).toHaveLength(1);
    expect(dialog()).toBeNull();
    expect(table()).toContain("jorge@example.com");
    expect(h.toast.error).toHaveBeenCalledWith(
      "Linked to Jorge Lim. The payment wasn't recorded: Pick one of our studios with an address.",
      expect.anything(),
    );
    expect(h.toast.success).not.toHaveBeenCalled();
    expect(reloaded()).toBe(false);
  });

  it("unticked, links as before and records nothing", async () => {
    await mount([savedNotBought(1)]);
    await click(menuItems("Link customer…")[0]!);
    await pickJorge();
    await click(inDialog("Link customer")!);
    await settle();
    expect(links()).toHaveLength(1);
    expect(records()).toHaveLength(0);
    expect(quotes()).toHaveLength(0);
    expect(h.toast.success).toHaveBeenCalledWith("Linked to Jorge Lim.");
  });
});

describe("Finish customisation… on the Results row menu", () => {
  const finishItems = () => menuItems("Finish customisation…");
  const finished = (n: number, extra: Record<string, unknown> = {}) =>
    row(n, { status: "held", assigned_size: "L", assigned_tier: "basic", final_amount: 300, currency: "SGD", customer_email: "ada@example.com", ...extra });
  const remount = async (rows: unknown[]) => {
    act(() => root?.unmount());
    root = null;
    host.remove();
    await mount(rows);
  };

  it("is offered on a Draft that stopped, and opens its Result page ready to choose the build", async () => {
    await mount([row(3)]);
    expect(table()).toMatch(/Stopped at|Saw their recommendation/);
    expect(table()).toContain("—");
    expect(recordItems()).toHaveLength(0);
    await click(finishItems()[0]!);
    expect(h.push).toHaveBeenCalledWith(`/en-sg/settings/results/${id(3)}?finish=1#assignment`);
  });

  it("is not offered on an Assist link or Partner-assisted Draft, on another Dropped reason, or once finished", async () => {
    await mount([row(4, { source: "staff_assisted" }), row(5, { attribution_source: "assist" }), savedNotBought(6), declined(7)]);
    expect(finishItems()).toHaveLength(0);
    await remount([finished(8)]);
    expect(finishItems()).toHaveLength(0);
  });

  it("once finished, the row shows its build and amount and offers Record in-store payment…", async () => {
    await mount([finished(9)]);
    expect(table()).toContain("Saved, not bought");
    expect(table()).toMatch(/300/);
    expect(table()).not.toMatch(/Not sized yet/i);
    expect(recordItems().length).toBeGreaterThan(0);
  });

  it("a finished Draft gets the They paid in store box in Link customer…", async () => {
    await mount([finished(10, { customer_email: null })]);
    await click(menuItems("Link customer…")[0]!);
    await pickJorge();
    expect(dialog()!.textContent).toContain("They paid in store");
  });
});
