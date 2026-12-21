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
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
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
vi.mock("@/components/ui/select", () => ({
  Select: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: () => null,
  SelectGroupLabel: () => null,
  SelectItem: () => null,
}));
vi.mock("@/components/ui/checkbox", () => ({
  Checkbox: ({ checked, onCheckedChange, ...rest }: { checked: boolean; onCheckedChange: (v: boolean) => void }) => (
    <input type="checkbox" checked={checked} onChange={(e) => onCheckedChange(e.target.checked)} {...rest} />
  ),
}));

const { default: ResultsPage } = await import("../results-client");

const WAITING = "00000000-0000-4000-8000-0000005e9001";
const ASSIGNED = "00000000-0000-4000-8000-0000005e9002";

const row = (id: string, name: string, extra: Record<string, unknown>) => ({
  id,
  data: { name },
  is_final: true,
  source: "online_purchase",
  customer_email: `${name.toLowerCase().replace(" ", ".")}@example.com`,
  created_at: "2026-12-16T02:00:00Z",
  updated_at: "2026-12-16T02:00:00Z",
  ...extra,
});
const WAITING_ROW = row(WAITING, "Mei Tan", {
  status: "awaiting_payment",
  order_id: "00000000-0000-4000-8000-0000005e0001",
  order_number: "MP-20261216-0005",
  order: { status: "pending", paid_at: null, payment_link_sent_at: "2026-12-16T02:01:00Z" },
});
const ASSIGNED_ROW = row(ASSIGNED, "Ada Lim", { status: "assigned", order_id: null, payment_intent_id: "pi_1" });

let deletes: string[] = [];
beforeEach(() => {
  deletes = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        deletes.push(decodeURIComponent(String(url).split("/").pop()!));
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true }) });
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

const mount = async (rows: unknown[]) => {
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
      />,
    ),
  );
  await act(async () => (host.querySelector('[data-tab="waiting"]') as HTMLElement).click());
};

const menuItems = (text: string) =>
  [...host.querySelectorAll("[data-row-menu] [data-menu-item]")].filter((b) => b.textContent?.trim() === text);
const bulkDelete = () =>
  [...host.querySelectorAll("button")].find((b) => !b.closest("[data-dialog]") && !b.closest("[data-row-menu]") && b.textContent?.trim() === "Delete") as
    | HTMLButtonElement
    | undefined;

describe("Results list: a Result awaiting payment on its Order", () => {
  it("has no Delete result in its row menu, while another Result does", async () => {
    await mount([WAITING_ROW]);
    expect(host.textContent).toContain("Mei Tan");
    expect(menuItems("Delete result")).toHaveLength(0);

    act(() => root?.unmount());
    host.remove();
    await mount([ASSIGNED_ROW]);
    expect(menuItems("Delete result").length).toBeGreaterThan(0);
  });

  it("is left out of a bulk Delete, and the confirm says it is kept", async () => {
    await mount([WAITING_ROW, ASSIGNED_ROW]);
    const selectAll = host.querySelector('[aria-label="Select all rows"]') as HTMLInputElement;
    await act(async () => selectAll.click());
    expect(host.textContent).toContain("2 selected");

    await act(async () => bulkDelete()!.click());
    const dialog = host.querySelector("[data-dialog]")!;
    expect(dialog.querySelector("h2")?.textContent).toBe("Delete 1 result(s)?");
    expect(dialog.textContent).toContain("1 awaiting payment on an Order will be kept");

    const confirm = [...dialog.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Delete")!;
    await act(async () => confirm.click());
    expect(deletes).toEqual([ASSIGNED]);
  });

  it("can't be bulk deleted when it is all that is selected", async () => {
    await mount([WAITING_ROW]);
    const selectAll = host.querySelector('[aria-label="Select all rows"]') as HTMLInputElement;
    await act(async () => selectAll.click());
    expect(host.textContent).toContain("1 selected");
    expect(bulkDelete()?.disabled).toBe(true);
  });
});
