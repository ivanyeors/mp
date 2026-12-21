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
const { RESULTS_CHANGED_EVENT } = await import("@/lib/results/results-changed");

const id = (n: number) => `00000000-0000-4000-8000-0000000d${String(n).padStart(4, "0")}`;
const row = (n: number, extra: Record<string, unknown> = {}) => ({
  id: id(n),
  data: { name: `Customer ${n}` },
  is_final: false,
  measured_by_type: "by_user",
  measured_by_staff_id: null,
  status: "held",
  source: "online_purchase",
  payment_intent_id: `pi_${n}`,
  customer_email: `c${n}@example.com`,
  created_at: "2026-12-16T02:00:00Z",
  updated_at: "2026-12-16T02:00:00Z",
  order_id: null,
  order: null,
  ...extra,
});

let announced = 0;
const onChanged = () => {
  announced += 1;
};
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  announced = 0;
  window.addEventListener(RESULTS_CHANGED_EVENT, onChanged);
  fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const ok = (body: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => body });
    if (String(url).includes("queue-counts")) return ok({ ok: true, counts: { to_do: 0, waiting: 0, done: 0, dropped: 0, archived: 1 } });
    if (init?.method === "POST" && String(url) === "/api/mp-config/responses") return ok({ ok: true, telegramStatus: "sent" });
    if (init?.method === "DELETE") return ok({ ok: true });
    if (String(url) === "/api/results/archive") return ok({ ok: true, archivedAt: "2026-12-17T00:00:00Z" });
    return new Promise(() => {});
  });
  vi.stubGlobal("fetch", fetchMock);
});

let root: Root | null = null;
let host: HTMLElement;
afterEach(() => {
  window.removeEventListener(RESULTS_CHANGED_EVENT, onChanged);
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
          counts: null,
        }}
      />,
    ),
  );
};
const press = async (b: Element | undefined) => {
  expect(b).toBeTruthy();
  await act(async () => (b as HTMLElement).click());
  for (let i = 0; i < 5; i++) await act(async () => {});
};
const buttons = (text: string, scope: ParentNode = host) =>
  [...scope.querySelectorAll("button")].filter((b) => b.textContent?.trim() === text);
const countReads = () => fetchMock.mock.calls.filter((c) => String(c[0]).includes("queue-counts")).length;

describe("an action on the Results page refreshes the counts and tells the sidebar", () => {
  it("after Send to Telegram", async () => {
    await mount([row(1)]);
    await press(buttons("Send to Telegram").find((b) => !b.closest("[data-row-menu]")));
    expect(countReads()).toBe(1);
    expect(announced).toBe(1);
  });

  it("after Delete", async () => {
    await mount([row(2)]);
    await press(buttons("Delete result")[0]);
    await press(buttons("Delete", host.querySelector("[data-dialog]")!)[0]);
    expect(countReads()).toBe(1);
    expect(announced).toBe(1);
  });

  it("after Archive", async () => {
    await mount([row(3, { status: "declined", payment_intent_id: null })]);
    await act(async () => (host.querySelector('[data-tab="dropped"]') as HTMLElement).click());
    await press(buttons("Archive result")[0]);
    expect(countReads()).toBe(1);
    expect(announced).toBe(1);
  });
});
