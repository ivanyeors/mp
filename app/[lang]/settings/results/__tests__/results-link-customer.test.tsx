// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { click, settle, typeField } from "@/components/block-editor/__tests__/dom";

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
    SelectItem: ({ children, value }: { children: ReactNode; value: string }) => {
      const pick = React.useContext(Pick);
      return (
        <button type="button" data-option={value} onClick={() => pick?.(value)}>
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

const id = (n: number) => `00000000-0000-4000-8000-0000000e${String(n).padStart(4, "0")}`;
const JORGE_ID = "00000000-0000-4000-8000-0000000c0001";
const MEI_ID = "00000000-0000-4000-8000-0000000c0002";
const ANA = "00000000-0000-4000-8000-0000000a0001";
const JORGE = { id: JORGE_ID, email: "jorge@example.com", first_name: "Jorge", last_name: "Lim", phone: null, lifecycle_stage: "lead" };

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
  created_at: "2026-12-10T02:00:00Z",
  updated_at: "2026-12-10T02:00:00Z",
  order_id: null,
  order: null,
  dropped_marketing: { state: "no_email" },
  ...extra,
});
const guestDraft = (n: number) =>
  row(n, {
    data: { name: "Ada", configurator: "full" },
    source: "online_customization",
    customer_email: "ada@example.com",
    dropped_marketing: { state: "no_consent" },
  });

type Call = { url: string; method: string; body: Record<string, unknown> | null };
type Answer = { status: number; body: unknown };
let calls: Call[];
let names: { holder: string | null; sleepers: { id: string; name: string }[] } | null;
let resultAnswers: Answer[];

const answer = ({ status, body }: Answer) => ({ ok: status < 400, status, json: async () => body });

beforeEach(() => {
  calls = [];
  names = { holder: "Jorge Lim", sleepers: [] };
  resultAnswers = [];
  for (const fn of Object.values(h.toast)) fn.mockReset();
  vi.stubGlobal(
    "fetch",
    vi.fn((input: string, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
      calls.push({ url, method, body });
      if (url.startsWith("/api/shop/customers?")) return Promise.resolve(answer({ status: 200, body: { ok: true, rows: [JORGE] } }));
      if (url === "/api/shop/customers" && method === "POST") {
        const row = { id: MEI_ID, email: "mei@example.com", first_name: "Mei", last_name: null, phone: "+6591234567" };
        return Promise.resolve(answer({ status: 200, body: { ok: true, row, created: true } }));
      }
      if (url === `/api/shop/customers/${MEI_ID}/sleepers`) {
        return Promise.resolve(answer({ status: 200, body: { ok: true, holder: "Mei", sleepers: [] } }));
      }
      if (/^\/api\/shop\/customers\/[^/]+\/sleepers$/.test(url)) {
        return Promise.resolve(answer(names ? { status: 200, body: { ok: true, ...names } } : { status: 500, body: { error: "down" } }));
      }
      if (/^\/api\/results\/[^/]+\/customer$/.test(url)) {
        const next = resultAnswers.shift() ?? {
          status: 200,
          body: {
            ok: true,
            customerId: body?.customerId,
            created: false,
            email: body?.customerId === MEI_ID ? "mei@example.com" : "jorge@example.com",
            marketingEmail: "not_subscribed",
            resultIds: [url.split("/")[3]],
          },
        };
        return Promise.resolve(answer(next));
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

const mount = async (
  rows: unknown[],
  opts: { tab?: string; canLinkCustomers?: boolean; canNamePillows?: boolean } = {},
) => {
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
        canNamePillows={opts.canNamePillows ?? true}
      />,
    ),
  );
  const tab = opts.tab ?? "dropped";
  if (tab !== "to_do") await act(async () => (host.querySelector(`[data-tab="${tab}"]`) as HTMLElement).click());
};

const linkItems = () =>
  [...host.querySelectorAll("[data-row-menu] [data-menu-item]")].filter(
    (b) => b.textContent?.trim() === "Link customer…",
  ) as HTMLButtonElement[];
const unlinkItems = () =>
  [...host.querySelectorAll("[data-row-menu] [data-menu-item]")].filter((b) => b.textContent?.trim() === "Unlink customer…");
const dialog = () => host.querySelector("[data-dialog]") as HTMLElement | null;
const inDialog = (text: string) =>
  [...(dialog()?.querySelectorAll("button") ?? [])].find((b) => b.textContent?.trim() === text) as HTMLButtonElement | undefined;
const resultPosts = () => calls.filter((c) => c.url.startsWith("/api/results/"));
const namesRead = () => calls.filter((c) => c.url.endsWith("/sleepers"));
const choices = () => [...(dialog()?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? [])];
const choice = (label: string) => choices().find((b) => b.textContent?.trim() === label)!;
const chosen = () => choices().filter((b) => b.getAttribute("aria-checked") === "true").map((b) => b.textContent?.trim());
const table = () => host.querySelector("tbody")!.textContent ?? "";

async function openLink() {
  await click(linkItems()[0]!);
}
async function pickJorge() {
  typeField(dialog()!.querySelector<HTMLInputElement>("#order-customer-search")!, "jorge");
  await settle(400);
  await settle();
  const listed = [...dialog()!.querySelectorAll<HTMLButtonElement>('ul[aria-label="Customers"] button')];
  await click(listed.find((b) => b.textContent?.includes("jorge@example.com"))!);
  await settle();
}
async function confirmLink() {
  await click(inDialog("Link customer")!);
  await settle();
}

describe("Link customer… on the Results row menu", () => {
  it("is not offered to Staff who may not change Customers", async () => {
    await mount([row(1)], { canLinkCustomers: false });
    expect(table()).toContain("Walk in");
    expect(linkItems()).toHaveLength(0);
    expect(host.textContent).toContain("Customer…");
  });

  it("is offered only on Dropped Results, not on one still to do", async () => {
    await mount([row(2, { status: "held", source: "online_purchase", payment_intent_id: "pi_2", authorized_amount: 320 })], { tab: "to_do" });
    expect(table()).toContain("Walk in");
    expect(linkItems()).toHaveLength(0);
  });

  it("sits right after Customer… and is enabled on a Draft with no email and on a guest's Draft with its own email", async () => {
    await mount([row(3), guestDraft(4)]);
    const items = linkItems();
    expect(items.length).toBeGreaterThanOrEqual(2);
    for (const item of items) {
      expect(item.disabled).toBe(false);
      expect(item.previousElementSibling?.textContent?.trim()).toBe("Customer…");
    }
  });

  it("asks before linking: Mobile and the ticked box, then links and patches the row in place", async () => {
    names = { holder: "Jorge Lim", sleepers: [] };
    await mount([row(5, { data: { name: "Jorge" } })]);
    expect(table()).toContain("No email");
    await openLink();
    expect(dialog()!.querySelector("h2")?.textContent).toBe("Link a customer");
    expect(dialog()!.textContent).toContain("Their email becomes this Result's");
    await pickJorge();

    expect(resultPosts()).toEqual([]);
    expect(dialog()!.querySelector("h2")?.textContent).toBe("Link Jorge Lim to this Result?");
    expect(dialog()!.textContent).toContain("jorge@example.com");
    expect(dialog()!.querySelector("#link-customer-phone")).not.toBeNull();
    const box = dialog()!.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(box.checked).toBe(true);

    typeField(dialog()!.querySelector<HTMLInputElement>("#link-customer-phone")!, "9123 4567");
    await confirmLink();

    expect(resultPosts()).toEqual([
      {
        url: `/api/results/${id(5)}/customer`,
        method: "POST",
        body: { mode: "link", customerId: JORGE_ID, phone: "9123 4567", marketingEmail: true },
      },
    ]);
    expect(dialog()).toBeNull();
    expect(table()).toContain("jorge@example.com");
    expect(table()).toContain("No consent");
    expect(table()).not.toContain("No email");
    expect(h.toast.success).toHaveBeenCalledWith("Linked to Jorge Lim.");
    expect(calls.some((c) => c.url.includes("/api/results/queue-counts") || c.url.startsWith("/api/mp-config/responses"))).toBe(false);
  });

  it.each([
    ["by its own customer_id", { customer_id: JORGE_ID, customer_email: "jorge@example.com" }],
    ["by its email", { customer_email: "jorge@example.com" }],
    ["by its email written another way", { customer_email: "Jorge@Example.com" }],
  ])("a Draft already that customer's %s, linked to them again, offers no Unlink customer…", async (_, owner) => {
    await mount([row(10, { data: { name: "Jorge" }, ...owner })]);
    await openLink();
    await pickJorge();
    await confirmLink();
    expect(resultPosts()).toHaveLength(1);
    expect(dialog()).toBeNull();
    expect(linkItems().length).toBeGreaterThan(0);
    expect(unlinkItems()).toHaveLength(0);
  });

  it("a guest's Draft linked to someone else offers Unlink customer…", async () => {
    await mount([guestDraft(11)]);
    expect(unlinkItems()).toHaveLength(0);
    await openLink();
    await pickJorge();
    await confirmLink();
    expect(dialog()).toBeNull();
    expect(unlinkItems().length).toBeGreaterThan(0);
    expect(unlinkItems()).toHaveLength(linkItems().length);
  });

  it("a link whose Audit Log entry wasn't written warns Staff, instead of a plain success", async () => {
    const notice = "Its Audit Log entry couldn't be written, so it can't be unlinked from here. Tell the owner.";
    resultAnswers = [
      {
        status: 200,
        body: { ok: true, customerId: JORGE_ID, created: false, email: "jorge@example.com", marketingEmail: null, resultIds: [id(12)], notice },
      },
    ];
    await mount([row(12, { data: { name: "Jorge" } })]);
    await openLink();
    await pickJorge();
    await confirmLink();
    expect(dialog()).toBeNull();
    expect(table()).toContain("jorge@example.com");
    expect(h.toast.warning).toHaveBeenCalledWith(`Linked to Jorge Lim. ${notice}`);
    expect(h.toast.success).not.toHaveBeenCalled();
  });

  it("unticking the box sends no consent", async () => {
    await mount([row(6, { data: { name: "Jorge Lim" } })]);
    await openLink();
    await pickJorge();
    await act(async () => dialog()!.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
    await confirmLink();
    expect(resultPosts()[0]!.body).toMatchObject({ marketingEmail: false });
  });

  it("links both builds of a Dropped pair in one request, and both rows take the email", async () => {
    const anchor = id(7);
    resultAnswers = [
      {
        status: 200,
        body: { ok: true, customerId: JORGE_ID, created: false, email: "jorge@example.com", marketingEmail: "subscribed", resultIds: [id(7), id(8)] },
      },
    ];
    const pair = [
      row(7, { status: "declined", source: "online_purchase", payment_intent_id: "pi_7", paired_build_id: anchor, data: { name: "Jorge Lim" } }),
      row(8, { status: "declined", source: "online_purchase", product_type: "bolster", paired_build_id: anchor, data: { name: "Jorge Lim" } }),
    ];
    await mount(pair);
    expect(table()).toContain("No email");
    await openLink();
    await pickJorge();
    expect(dialog()!.querySelector("h2")?.textContent).toBe("Link Jorge Lim to this Mpillow and Mbolster?");
    await confirmLink();
    expect(resultPosts().map((c) => c.url)).toEqual([`/api/results/${id(7)}/customer`]);
    expect(dialog()).toBeNull();
    expect(table()).toContain("jorge@example.com");
    expect(table()).not.toContain("No email");
    expect(h.toast.error).not.toHaveBeenCalled();
  });

  it("a refused pair leaves both rows as they were, and the dialog open", async () => {
    const anchor = id(9);
    resultAnswers = [{ status: 409, body: { error: "This Result's email is where its emails and link already go." } }];
    await mount([
      row(9, { status: "declined", source: "online_purchase", payment_intent_id: "pi_9", paired_build_id: anchor, data: { name: "Jorge Lim" } }),
      row(10, { status: "declined", source: "online_purchase", product_type: "bolster", paired_build_id: anchor, data: { name: "Jorge Lim" } }),
    ]);
    const before = table();
    await openLink();
    await pickJorge();
    await confirmLink();
    expect(resultPosts()).toHaveLength(1);
    expect(dialog()!.querySelector('[role="alert"]')?.textContent).toContain("This Result's email");
    expect(table()).toBe(before);
    expect(h.toast.success).not.toHaveBeenCalled();
  });

  it("when one build of a pair stayed linked, says so, and that its Audit Log entry wasn't written, and shows that build linked", async () => {
    const anchor = id(20);
    const stayed = "The Mpillow stayed linked to jorge@example.com, but the Mbolster didn't link. Reload, then link the Mbolster again.";
    const notice = "Its Audit Log entry couldn't be written, so it can't be unlinked from here. Tell the owner.";
    resultAnswers = [
      {
        status: 500,
        body: {
          error: stayed,
          customerId: JORGE_ID,
          created: false,
          email: "jorge@example.com",
          marketingEmail: "subscribed",
          resultIds: [anchor],
          notice,
        },
      },
    ];
    await mount([
      row(20, { status: "declined", source: "online_purchase", payment_intent_id: "pi_20", paired_build_id: anchor, data: { name: "Jorge Lim" } }),
      row(21, { status: "declined", source: "online_purchase", product_type: "bolster", paired_build_id: anchor, data: { name: "Jorge Lim" } }),
    ]);
    await openLink();
    await pickJorge();
    await confirmLink();
    expect(dialog()).toBeNull();
    expect(h.toast.error).toHaveBeenCalledWith(stayed);
    expect(h.toast.warning).toHaveBeenCalledWith(notice);
    expect(h.toast.success).not.toHaveBeenCalled();
    expect(table()).toContain("jorge@example.com");
    expect(table()).toContain("No email");
  });

  it("a refusal shows in the dialog, which stays open, and the row is unchanged", async () => {
    resultAnswers = [{ status: 409, body: { error: "This Result changed while you were editing it. Reload and try again." } }];
    await mount([row(11, { data: { name: "Jorge Lim" } })]);
    await openLink();
    await pickJorge();
    await confirmLink();
    expect(dialog()!.querySelector("h2")?.textContent).toBe("Link Jorge Lim to this Result?");
    expect(dialog()!.querySelector('[role="alert"]')?.textContent).toContain("This Result changed");
    expect(table()).toContain("No email");
    expect(table()).not.toContain("jorge@example.com");
    expect(h.toast.success).not.toHaveBeenCalled();
  });

  it("New customer creates them, then confirms, then links", async () => {
    await mount([row(12, { data: { name: "Mei" } })]);
    await openLink();
    await click(dialog()!.querySelector<HTMLElement>('[data-tab="new"]')!);
    typeField(dialog()!.querySelector<HTMLInputElement>("#order-customer-first-name")!, "Mei");
    typeField(dialog()!.querySelector<HTMLInputElement>("#order-customer-email")!, "mei@example.com");
    expect(dialog()!.querySelector("#order-customer-email-help")?.textContent).toContain("This Result's emails go here.");
    await click(inDialog("Create customer and continue")!);
    await settle();

    expect(calls.filter((c) => c.url === "/api/shop/customers" && c.method === "POST")).toHaveLength(1);
    expect(resultPosts()).toEqual([]);
    expect(dialog()!.querySelector("h2")?.textContent).toBe("Link Mei to this Result?");
    expect(dialog()!.querySelector("#link-customer-phone")).toBeNull();
    expect(choices()).toEqual([]);
    await confirmLink();
    expect(resultPosts()[0]!.body).toEqual({ mode: "link", customerId: MEI_ID, marketingEmail: true });
  });
});

describe("Link customer…: Who is this for?", () => {
  it("is not asked when the account holder is the only person on it, even for a Result in another name, and nothing is sent", async () => {
    names = { holder: "Jorge Lim", sleepers: [] };
    await mount([row(13, { data: { name: "Mei Ling" } })]);
    await openLink();
    await pickJorge();
    expect(namesRead()).toHaveLength(1);
    expect(dialog()!.textContent).not.toContain("Who is this for?");
    expect(choices()).toEqual([]);
    await confirmLink();
    expect(resultPosts()[0]!.body).not.toHaveProperty("pillowFor");
  });

  it("with one more person on the account, offers the holder, that person, then someone else, choosing the Result's name", async () => {
    names = { holder: "Jorge Lim", sleepers: [{ id: ANA, name: "Ana" }] };
    await mount([row(14, { data: { name: "Ana" } })]);
    await openLink();
    await pickJorge();
    expect(dialog()!.textContent).toContain("Who is this for?");
    expect(choices().map((b) => b.textContent?.trim())).toEqual(["For Jorge Lim", "For Ana", "For someone else"]);
    expect(chosen()).toEqual(["For Ana"]);
    expect(dialog()!.textContent).not.toMatch(/sleeper/i);
    await confirmLink();
    expect(resultPosts()[0]!.body).toMatchObject({ pillowFor: { sleeperId: ANA } });
  });

  it("Staff can say it is the account holder's", async () => {
    names = { holder: "Jorge Lim", sleepers: [{ id: ANA, name: "Ana" }] };
    await mount([row(15, { data: { name: "Ana" } })]);
    await openLink();
    await pickJorge();
    await click(choice("For Jorge Lim"));
    expect(chosen()).toEqual(["For Jorge Lim"]);
    await confirmLink();
    expect(resultPosts()[0]!.body).toMatchObject({ pillowFor: "self" });
  });

  it("a Result in the holder's name starts on the holder", async () => {
    names = { holder: "Jorge Lim", sleepers: [{ id: ANA, name: "Ana" }] };
    await mount([row(16, { data: { name: "jorge" } })]);
    await openLink();
    await pickJorge();
    expect(chosen()).toEqual(["For Jorge Lim"]);
  });

  it("a Result in a new name must be answered; For someone else takes the Result's name, which must not be blank", async () => {
    names = { holder: "Jorge Lim", sleepers: [{ id: ANA, name: "Ana" }] };
    await mount([row(17, { data: { name: "Mei Ling" } })]);
    await openLink();
    await pickJorge();
    expect(chosen()).toEqual([]);
    await confirmLink();
    expect(dialog()!.querySelector('[role="alert"]')?.textContent).toBe("Choose who this is for.");
    expect(resultPosts()).toEqual([]);

    await click(choice("For someone else"));
    const typed = dialog()!.querySelector<HTMLInputElement>("#link-customer-new-name")!;
    expect(typed.value).toBe("Mei Ling");
    typeField(typed, "  ");
    await confirmLink();
    expect(dialog()!.querySelector('[role="alert"]')?.textContent).toBe("Type their name.");
    expect(resultPosts()).toEqual([]);

    typeField(typed, "Mei");
    await confirmLink();
    expect(resultPosts()[0]!.body).toMatchObject({ pillowFor: { newName: "Mei" } });
  });

  it("when the names can't be read, says so and links without an answer", async () => {
    names = null;
    await mount([row(18, { data: { name: "Ana" } })]);
    await openLink();
    await pickJorge();
    expect(dialog()!.textContent).toContain("Couldn't read the names on this account");
    expect(choices()).toEqual([]);
    await confirmLink();
    expect(resultPosts()[0]!.body).not.toHaveProperty("pillowFor");
  });

  it("Staff who may not name pillows are not asked, and send no answer", async () => {
    names = { holder: "Jorge Lim", sleepers: [{ id: ANA, name: "Ana" }] };
    await mount([row(19, { data: { name: "Ana" } })], { canNamePillows: false });
    await openLink();
    await pickJorge();
    expect(namesRead()).toEqual([]);
    expect(choices()).toEqual([]);
    await confirmLink();
    expect(resultPosts()[0]!.body).not.toHaveProperty("pillowFor");
  });
});
