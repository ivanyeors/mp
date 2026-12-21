// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { click, settle } from "@/components/block-editor/__tests__/dom";

const h = vi.hoisted(() => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg/settings/results",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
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

const { default: ResultsPage } = await import("../results-client");
const { ResultCustomerPanel } = await import("../[id]/result-customer-panel");

const id = (n: number) => `00000000-0000-4000-8000-0000000e${String(n).padStart(4, "0")}`;
const JORGE_ID = "00000000-0000-4000-8000-0000000c0001";
const GUEST_ID = "00000000-0000-4000-8000-0000000c0002";

const row = (n: number, extra: Record<string, unknown> = {}) => ({
  id: id(n),
  data: { name: "Ada" },
  is_final: false,
  measured_by_type: "by_user",
  measured_by_staff_id: null,
  status: null,
  source: "online_customization",
  product_type: "pillow",
  paired_build_id: null,
  payment_intent_id: null,
  authorized_amount: null,
  customer_id: JORGE_ID,
  customer_email: "jorge@example.com",
  created_at: "2026-12-10T02:00:00Z",
  updated_at: "2026-12-10T02:00:00Z",
  order_id: null,
  order: null,
  dropped_marketing: { state: "no_consent" },
  staff_linked: true,
  ...extra,
});

const ACCOUNT = { id: JORGE_ID, email: "jorge@example.com", name: "Jorge Lim" };
const unpaidPreview = (n: number) => ({
  ok: true,
  account: ACCOUNT,
  target: { customerId: GUEST_ID, email: "guest@example.com", name: "Gwen" },
  order: null,
  resultIds: [id(n)],
  consentStays: false,
});
const paidPreview = (n: number) => ({
  ...unpaidPreview(n),
  order: { id: "o-1", orderNumber: "1043", paid: true, points: 310, pointsKept: 0 },
});

type Call = { url: string; method: string };
type Answer = { status: number; body: unknown };
let calls: Call[];
let previewAnswer: Answer;
let unlinkAnswer: Answer;

const answer = ({ status, body }: Answer) => ({ ok: status < 400, status, json: async () => body });

beforeEach(() => {
  calls = [];
  previewAnswer = { status: 200, body: unpaidPreview(1) };
  unlinkAnswer = {
    status: 200,
    body: {
      ok: true,
      results: [{ id: id(1), customerId: null, email: "guest@example.com" }],
      customerId: GUEST_ID,
      email: "guest@example.com",
      created: false,
      marketingEmail: "subscribed",
      orderNumber: null,
      pointsTaken: 0,
      notice: null,
    },
  };
  for (const fn of Object.values(h.toast)) fn.mockReset();
  vi.stubGlobal(
    "fetch",
    vi.fn((input: string, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      calls.push({ url, method });
      if (/^\/api\/results\/[^/]+\/customer\/unlink$/.test(url)) return Promise.resolve(answer(method === "POST" ? unlinkAnswer : previewAnswer));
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

const mount = async (rows: unknown[], opts: { tab?: string; canLinkCustomers?: boolean } = {}) => {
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
        canLinkCustomers={opts.canLinkCustomers ?? true}
        canNamePillows
      />,
    ),
  );
  const tab = opts.tab ?? "dropped";
  if (tab !== "to_do") await act(async () => (host.querySelector(`[data-tab="${tab}"]`) as HTMLElement).click());
};

const unlinkItems = () =>
  [...host.querySelectorAll("tbody [data-row-menu] [data-menu-item]")].filter(
    (b) => b.textContent?.trim() === "Unlink customer…",
  ) as HTMLButtonElement[];
const dialog = () => host.querySelector("[data-dialog]") as HTMLElement | null;
const inDialog = (text: string) =>
  [...(dialog()?.querySelectorAll("button") ?? [])].find((b) => b.textContent?.trim() === text) as HTMLButtonElement | undefined;
const posts = () => calls.filter((c) => c.method === "POST");
const table = () => host.querySelector("tbody")!.textContent ?? "";

describe("Unlink customer… on the Results row menu", () => {
  it("is offered only to Staff who may change Customers, and only on a Result Staff linked", async () => {
    await mount([row(1), row(2, { staff_linked: false })], { canLinkCustomers: false });
    expect(table()).toContain("jorge@example.com");
    expect(unlinkItems()).toHaveLength(0);
    act(() => root?.unmount());
    host.remove();

    await mount([row(1), row(2, { staff_linked: false, customer_email: "else@example.com" })]);
    expect(unlinkItems()).toHaveLength(1);
  });

  it("asks first, naming the customer and where it goes, then unlinks and patches the row in place", async () => {
    await mount([row(1)]);
    await click(unlinkItems()[0]!);
    await settle();
    expect(dialog()!.querySelector("h2")?.textContent).toBe("Unlink customer");
    expect(dialog()!.textContent).toContain("Unlink this Result from Jorge Lim (jorge@example.com)?");
    expect(dialog()!.textContent).toContain("It goes back to guest@example.com (Gwen), the email it had before the link.");
    expect(dialog()!.textContent).not.toContain("Points");
    expect(posts()).toEqual([]);

    await click(inDialog("Unlink customer")!);
    await settle();
    expect(posts().map((c) => c.url)).toEqual([`/api/results/${id(1)}/customer/unlink`]);
    expect(dialog()).toBeNull();
    expect(table()).toContain("guest@example.com");
    expect(table()).not.toContain("jorge@example.com");
    expect(unlinkItems()).toHaveLength(0);
    expect(h.toast.success).toHaveBeenCalledWith("Unlinked: the Result is as it was before the link.");
  });

  it("for a paid Result, says its Order moves and how many Points come off the account", async () => {
    previewAnswer = { status: 200, body: paidPreview(3) };
    unlinkAnswer = {
      status: 200,
      body: { ...(unlinkAnswer.body as object), results: [{ id: id(3), customerId: null, email: "guest@example.com" }], orderNumber: "1043", pointsTaken: 310 },
    };
    await mount([row(3, { status: "captured", source: "online_purchase", order_id: "o-1", order: { id: "o-1", order_number: "1043", status: "confirmed", paid_at: "2026-12-12T00:00:00Z" } })], { tab: "done" });
    await click(unlinkItems()[0]!);
    await settle();
    expect(dialog()!.textContent).toContain("Its Order 1043 moves to guest@example.com too, and 310 Points come off Jorge Lim's account.");
    await click(inDialog("Unlink customer")!);
    await settle();
    expect(h.toast.success).toHaveBeenCalledWith("Unlinked. Order 1043 moved, and 310 Points came off Jorge Lim's account.");
  });

  it("says the marketing email consent the link gave stays, only when the link gave it", async () => {
    previewAnswer = { status: 200, body: { ...unpaidPreview(7), consentStays: true } };
    await mount([row(7)]);
    await click(unlinkItems()[0]!);
    await settle();
    expect(dialog()!.textContent).toContain(
      "The marketing email consent ticked for Jorge Lim when it was linked stays on their account: Unlink doesn't change it.",
    );
    await click(inDialog("Cancel")!);
    previewAnswer = { status: 200, body: unpaidPreview(7) };
    await click(unlinkItems()[0]!);
    await settle();
    expect(dialog()!.textContent).not.toContain("marketing email consent");
  });

  it("it went through with something Staff must know: a warning says what, not a plain success", async () => {
    unlinkAnswer = {
      status: 200,
      body: {
        ...(unlinkAnswer.body as object),
        results: [{ id: id(8), customerId: null, email: "guest@example.com" }],
        notice: "Its Audit Log entry couldn't be written, so there's no record of who unlinked it. Tell the owner.",
      },
    };
    await mount([row(8)]);
    await click(unlinkItems()[0]!);
    await settle();
    await click(inDialog("Unlink customer")!);
    await settle();
    expect(h.toast.warning).toHaveBeenCalledWith(
      "Unlinked. Its Audit Log entry couldn't be written, so there's no record of who unlinked it. Tell the owner.",
    );
    expect(h.toast.success).not.toHaveBeenCalled();
    expect(table()).toContain("guest@example.com");
  });

  it("a refusal shows instead of the button, and nothing is sent", async () => {
    previewAnswer = {
      status: 409,
      body: { error: "This Result had no email before it was linked, and Order 1043 must keep one, so it stays with Jorge Lim." },
    };
    await mount([row(4)]);
    await click(unlinkItems()[0]!);
    await settle();
    expect(dialog()!.querySelector('[role="alert"]')?.textContent).toContain("must keep one, so it stays with Jorge Lim.");
    expect(inDialog("Unlink customer")).toBeUndefined();
    expect(posts()).toEqual([]);
    expect(table()).toContain("jorge@example.com");
  });

  it("a refusal at the last step keeps the dialog open and the row as it was", async () => {
    unlinkAnswer = { status: 409, body: { error: "This Result changed while you were editing it. Reload and try again." } };
    await mount([row(5)]);
    await click(unlinkItems()[0]!);
    await settle();
    await click(inDialog("Unlink customer")!);
    await settle();
    expect(dialog()!.textContent).toContain("This Result changed while you were editing it.");
    expect(table()).toContain("jorge@example.com");
  });
});

describe("Unlink customer on the Result page's Customer panel", () => {
  const mountPanel = async (staffLinked: boolean, onChanged = vi.fn()) => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () =>
      root!.render(
        <ResultCustomerPanel
          resultId={id(6)}
          resultName="Ada"
          resultEmail="jorge@example.com"
          resultPhone={null}
          editable={false}
          customer={{ id: JORGE_ID, name: "Jorge Lim", email: "jorge@example.com", phone: null, stage: "lead", detail: null, purchases: 0, marketingEmail: null }}
          canEdit
          staffLinked={staffLinked}
          customerHref={(cid) => `/en-sg/settings/customers/${cid}`}
          onChanged={onChanged}
        />,
      ),
    );
    return onChanged;
  };
  const panelButton = (label: string) =>
    [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === label) as HTMLButtonElement | undefined;

  it("is there only when Staff linked this Result", async () => {
    await mountPanel(false);
    expect(panelButton("Unlink customer")).toBeUndefined();
  });

  it("opens the same confirm, and refreshes the page once unlinked", async () => {
    previewAnswer = { status: 200, body: paidPreview(6) };
    const onChanged = await mountPanel(true);
    await click(panelButton("Unlink customer")!);
    await settle();
    expect(dialog()!.textContent).toContain("310 Points come off Jorge Lim's account.");
    await click(inDialog("Unlink customer")!);
    await settle();
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(dialog()).toBeNull();
  });
});
