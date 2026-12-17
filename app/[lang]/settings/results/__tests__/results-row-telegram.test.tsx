// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@/components/block-editor/__tests__/dom";

vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg/settings/results",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));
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

const STAFF_ID = "00000000-0000-4000-8000-00000000a001";
const id = (n: number) => `00000000-0000-4000-8000-0000000b${String(n).padStart(4, "0")}`;

const row = (n: number, extra: Record<string, unknown> = {}) => ({
  id: id(n),
  data: { name: `Customer ${n}` },
  is_final: false,
  measured_by_type: null,
  measured_by_staff_id: null,
  status: "held",
  source: "online_purchase",
  payment_intent_id: `pi_${n}`,
  authorized_amount: 320,
  customer_email: `c${n}@example.com`,
  created_at: "2026-12-16T02:00:00Z",
  updated_at: "2026-12-16T02:00:00Z",
  order_id: null,
  order: null,
  ...extra,
});

type Post = { id: string; isFinal?: boolean; measuredBy?: { type: string; staffId?: string } };
let posts: Post[] = [];

beforeEach(() => {
  posts = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === "POST" && String(url) === "/api/mp-config/responses") {
        posts.push(JSON.parse(String(init.body)) as Post);
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true, telegramStatus: "sent" }) });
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

const mount = async (rows: unknown[], tab = "to_do") => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <ResultsPage
        initialData={{
          responses: { ok: true, rows: rows as never, locations: [], count: rows.length, limit: 200, offset: 0 },
          staff: { ok: true, rows: [{ id: STAFF_ID, name: "Wei", memberId: "m1" }] },
        }}
      />,
    ),
  );
  if (tab !== "to_do") await act(async () => (host.querySelector(`[data-tab="${tab}"]`) as HTMLElement).click());
};

const outsideMenus = (text: string) =>
  [...host.querySelectorAll("button")].filter(
    (b) => !b.closest("[data-row-menu]") && !b.closest("[data-dialog]") && b.textContent?.trim() === text,
  ) as HTMLButtonElement[];
const rowButton = (rowId: string, text: string) => {
  const tr = [...host.querySelectorAll("tr")].find(
    (r) => r.querySelector('[aria-label="Select row"]') && r.textContent?.includes(`Customer ${Number(rowId.slice(-4))}`),
  );
  return [...(tr?.querySelectorAll("button") ?? [])].find(
    (b) => !b.closest("[data-row-menu]") && b.textContent?.trim() === text,
  ) as HTMLButtonElement | undefined;
};
const menuItems = (text: string) =>
  [...host.querySelectorAll("[data-row-menu] [data-menu-item]")].filter((b) => b.textContent?.trim() === text) as HTMLButtonElement[];
const dialog = () => host.querySelector("[data-dialog]");
const pick = async (value: string) =>
  act(async () => (dialog()!.querySelector(`[data-option="${value}"]`) as HTMLElement).click());
const saveAndSend = async () =>
  act(async () =>
    ([...dialog()!.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Save and send") as HTMLElement).click(),
  );
const press = async (b: HTMLElement | undefined) => {
  expect(b).toBeTruthy();
  await act(async () => b!.click());
};

describe("Send to Telegram from the Results list", () => {
  it("on a To do row with nobody chosen, asks who measured, saves it, then sends once", async () => {
    await mount([row(1)]);
    await press(rowButton(id(1), "Send to Telegram"));

    expect(posts).toEqual([]);
    expect(dialog()?.querySelector("h2")?.textContent).toBe("Who measured?");
    const confirm = [...dialog()!.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Save and send")!;
    expect(confirm.disabled).toBe(true);

    await pick(`staff:${STAFF_ID}`);
    await saveAndSend();

    expect(posts.map((p) => ({ id: p.id, isFinal: p.isFinal ?? null, measuredBy: p.measuredBy ?? null }))).toEqual([
      { id: id(1), isFinal: null, measuredBy: { type: "staff", staffId: STAFF_ID } },
      { id: id(1), isFinal: true, measuredBy: null },
    ]);
    expect(dialog()).toBeNull();

    const sent = rowButton(id(1), "Sent to group");
    expect(sent?.disabled).toBe(true);
    await act(async () => sent!.click());
    expect(posts.filter((p) => p.isFinal)).toHaveLength(1);
  });

  it("sends at once, without asking, when Measured by is already set", async () => {
    await mount([row(2, { measured_by_type: "by_user" })]);
    await press(rowButton(id(2), "Send to Telegram"));
    expect(dialog()).toBeNull();
    expect(posts).toEqual([expect.objectContaining({ id: id(2), isFinal: true })]);
  });

  it("cannot send a row that was already sent, on To do or from another tab's row menu", async () => {
    await mount([row(3, { is_final: true, measured_by_type: "by_user" })]);
    const sent = rowButton(id(3), "Sent to group");
    expect(sent?.disabled).toBe(true);
    expect(rowButton(id(3), "Send to Telegram")).toBeUndefined();

    act(() => root?.unmount());
    host.remove();
    await mount([row(4, { status: "declined", is_final: true, measured_by_type: "by_user" })], "dropped");
    expect(menuItems("Send to Telegram")).toHaveLength(0);
    const items = menuItems("Sent to group");
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) expect(item.disabled).toBe(true);
    expect(posts).toEqual([]);
  });

  it("is in the row menu, not a row button, on tabs other than To do", async () => {
    await mount([row(5, { status: "declined", measured_by_type: "by_user" })], "dropped");
    expect(rowButton(id(5), "Send to Telegram")).toBeUndefined();
    await press(menuItems("Send to Telegram")[0]);
    expect(posts).toEqual([expect.objectContaining({ id: id(5), isFinal: true })]);
  });

  it("bulk: skips sent rows, asks once, and applies the answer only to selected rows that have none", async () => {
    await mount([
      row(6, { is_final: true, measured_by_type: "by_user" }),
      row(7, { measured_by_type: "staff", measured_by_staff_id: STAFF_ID }),
      row(8),
      row(9),
    ]);
    await act(async () => (host.querySelector('[aria-label="Select all rows"]') as HTMLInputElement).click());
    await press(outsideMenus("Send to Telegram").find((b) => !b.closest("tr")));

    expect(dialog()?.textContent).toContain("2 of the 3 results to send have nobody chosen");
    expect(posts).toEqual([]);
    await pick("by_user");
    await saveAndSend();

    const saved = posts.filter((p) => p.measuredBy).map((p) => [p.id, p.measuredBy]);
    expect(saved).toEqual([
      [id(8), { type: "by_user" }],
      [id(9), { type: "by_user" }],
    ]);
    const sentIds = posts.filter((p) => p.isFinal).map((p) => p.id);
    expect(sentIds.sort()).toEqual([id(7), id(8), id(9)]);
    expect(posts.some((p) => p.id === id(6))).toBe(false);
    expect(dialog()).toBeNull();
  });

  it("a Paired build is one row and sends its anchor", async () => {
    const anchor = id(10);
    await mount([
      row(10, { paired_build_id: anchor, product_type: "pillow", measured_by_type: "by_user" }),
      row(11, { paired_build_id: anchor, product_type: "bolster", data: { name: "Customer 10" }, measured_by_type: "by_user" }),
    ]);
    expect(host.querySelectorAll('tr [aria-label="Select row"]')).toHaveLength(1);
    await press(rowButton(anchor, "Send to Telegram"));
    expect(posts.map((p) => [p.id, p.isFinal])).toEqual([[anchor, true]]);
  });
});
