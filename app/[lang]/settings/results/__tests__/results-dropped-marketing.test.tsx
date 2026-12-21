// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@/components/block-editor/__tests__/dom";

const nav = vi.hoisted(() => ({ query: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg/settings/results",
  useSearchParams: () => new URLSearchParams(nav.query),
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
const { parseCustomerFilters } = await import("@/lib/crm/customer-filters");

const id = (n: number) => `00000000-0000-4000-8000-0000000d${String(n).padStart(4, "0")}`;
const row = (n: number, extra: Record<string, unknown> = {}) => ({
  id: id(n),
  data: { name: `Customer ${n}` },
  is_final: false,
  measured_by_type: null,
  measured_by_staff_id: null,
  status: "declined",
  source: "online_purchase",
  payment_intent_id: `pi_${n}`,
  authorized_amount: 320,
  customer_email: `c${n}@example.com`,
  created_at: "2026-12-10T02:00:00Z",
  updated_at: "2026-12-10T02:00:00Z",
  order_id: null,
  order: null,
  dropped_marketing: null,
  ...extra,
});

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
});

let root: Root | null = null;
let host: HTMLElement;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  vi.unstubAllGlobals();
});

const mount = async (rows: unknown[], opts: { canOpenCustomers?: boolean; query?: string } = {}) => {
  nav.query = opts.query ?? "";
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
        canOpenCustomers={opts.canOpenCustomers ?? true}
      />,
    ),
  );
};
const openTab = async (tab: string) => act(async () => (host.querySelector(`[data-tab="${tab}"]`) as HTMLElement).click());
const emailLinks = () => [...host.querySelectorAll("a")].filter((a) => a.textContent?.trim() === "Email these customers");

describe("the Dropped tab hands its customers to marketing", () => {
  const rows = [
    row(1, { dropped_marketing: { state: "reminders_sent", sent: 2, of: 3 } }),
    row(2, { dropped_marketing: { state: "no_consent" } }),
    row(3, { customer_email: null, dropped_marketing: { state: "no_email" } }),
    row(4, { status: "held", created_at: "2026-12-16T02:00:00Z", dropped_marketing: null }),
  ];

  it("links to the Customers list filtered to Customisation: Dropped, any reason, any age", async () => {
    await mount(rows);
    expect(emailLinks()).toEqual([]);
    await openTab("dropped");
    const [link] = emailLinks();
    expect(link).toBeTruthy();
    const href = new URL(link!.getAttribute("href")!, "https://mpillow.test");
    expect(href.pathname).toBe("/en-sg/settings/customers");
    expect(href.search).toBe("?dropped=any");
    const { filters, ignored } = parseCustomerFilters(href.searchParams);
    expect(ignored).toEqual([]);
    expect(filters.dropped).toEqual({ reason: "any", age: null });
  });

  it("is not shown to Staff who may not open Customers", async () => {
    await mount(rows, { canOpenCustomers: false });
    await openTab("dropped");
    expect(host.textContent).toContain("Reminder 2 of 3 sent");
    expect(emailLinks()).toEqual([]);
  });

  it("carries none of the Results view's URL state when the page was opened with a tab and filters", async () => {
    await mount(rows, { query: "tab=dropped&q=lim&source=manual&order=no_order" });
    const [link] = emailLinks();
    expect(link).toBeTruthy();
    const href = new URL(link!.getAttribute("href")!, "https://mpillow.test");
    expect(href.pathname).toBe("/en-sg/settings/customers");
    expect(href.search).toBe("?dropped=any");
  });

  it("says under each Dropped row's status what marketing can do with it", async () => {
    await mount(rows);
    await openTab("dropped");
    const text = host.textContent ?? "";
    expect(text).toContain("Reminder 2 of 3 sent");
    expect(text).toContain("No consent");
    expect(text).toContain("No email");
  });
});
