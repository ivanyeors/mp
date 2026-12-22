// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@/components/block-editor/__tests__/dom";

vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg/settings/results",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));
vi.mock("@/components/admin/assist-link-card", () => ({ AssistLinkCard: () => <div data-assist-link /> }));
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

const id = (n: number) => `00000000-0000-4000-8000-0000000b${String(n).padStart(4, "0")}`;
const row = (n: number) => ({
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
});

let writes: string[] = [];
beforeEach(() => {
  writes = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      if (init?.method && init.method !== "GET") writes.push(`${init.method} ${url}`);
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

const mount = async (canEdit: boolean) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <ResultsPage
        canEdit={canEdit}
        canMarkPaid={canEdit}
        canLinkCustomers={canEdit}
        initialData={{
          responses: { ok: true, rows: [row(1)] as never, locations: [], count: 1, limit: 200, offset: 0 },
          staff: { ok: true, rows: [] },
        }}
      />,
    ),
  );
};

const texts = (selector: string) => [...host.querySelectorAll(selector)].map((b) => b.textContent?.trim());
const rowButtons = () =>
  [...host.querySelectorAll("tr")]
    .find((r) => r.querySelector('[aria-label="Select row"]'))!
    .querySelectorAll("button:not([data-menu-item])");
const selectRow = async () =>
  act(async () => (host.querySelector('input[aria-label="Select row"]') as HTMLInputElement).click());
const WRITES = ["Assign build", "Send to Telegram", "Request payment", "Archive result", "Delete result", "Set location", "Archive", "Delete"];

describe("Results list for a role with Results and not Results Edit", () => {
  it("offers only reads: Open and Customer in the menu, Open as the row action, Export CSV for a selection, and no assist link", async () => {
    await mount(false);
    expect(host.querySelector("[data-assist-link]")).toBeNull();
    expect([...new Set(texts("[data-row-menu] [data-menu-item]"))]).toEqual(["Open result", "Customer…"]);
    expect([...rowButtons()].map((b) => b.textContent?.trim())).toEqual(["Open"]);

    await selectRow();
    const all = texts("button");
    expect(all).toContain("Export CSV");
    for (const write of WRITES) expect(all).not.toContain(write);
    expect(writes).toEqual([]);
  });

  it("offers the writes, and the assist link, to a role with Results Edit", async () => {
    await mount(true);
    expect(host.querySelector("[data-assist-link]")).not.toBeNull();
    expect(texts("[data-row-menu] [data-menu-item]")).toEqual(
      expect.arrayContaining(["Request payment", "Archive result", "Delete result"]),
    );
    expect([...rowButtons()].map((b) => b.textContent?.trim())).toEqual(["Assign build", "Send to Telegram"]);

    await selectRow();
    expect(texts("button")).toEqual(expect.arrayContaining(["Set location", "Send to Telegram", "Export CSV", "Archive", "Delete"]));
  });
});
