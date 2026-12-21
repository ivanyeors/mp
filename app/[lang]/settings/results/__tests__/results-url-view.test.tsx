// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@/components/block-editor/__tests__/dom";

const h = vi.hoisted(() => ({ query: "" }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg/settings/results",
  useSearchParams: () => new URLSearchParams(h.query),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));
vi.mock("@/components/admin/assist-link-card", () => ({ AssistLinkCard: () => null }));
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: () => null,
  DropdownMenuTrigger: () => null,
  DropdownMenuContent: () => null,
  DropdownMenuItem: () => null,
  DropdownMenuLabel: () => null,
  DropdownMenuSeparator: () => null,
}));
vi.mock("@/components/ui/tabs", () => ({
  Tabs: ({ children, value, onValueChange }: { children: ReactNode; value: string; onValueChange: (v: string) => void }) => (
    <div
      data-active-tab={value}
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
vi.mock("@/components/ui/select", () => ({
  Select: ({ children, value, onValueChange }: { children: ReactNode; value: string; onValueChange: (v: string) => void }) => (
    <select data-select value={value} onChange={(e) => onValueChange(e.target.value)}>
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectItem: ({ children, value }: { children: ReactNode; value: string }) => <option value={value}>{children}</option>,
}));

const { default: ResultsPage } = await import("../results-client");

const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

const row = (id: string, name: string, extra: Record<string, unknown>) => ({
  id,
  data: { name },
  is_final: true,
  source: "online_purchase",
  customer_email: `${id}@example.com`,
  created_at: ago(1),
  updated_at: ago(0),
  ...extra,
});

const TO_DO_NEW = row("00000000-0000-4000-8000-000000050001", "Newer Lim", { status: "held", payment_intent_id: "pi_1", created_at: ago(1) });
const TO_DO_OLD = row("00000000-0000-4000-8000-000000050002", "Older Tan", { status: "held", payment_intent_id: "pi_2", created_at: ago(4) });
const WAITING = row("00000000-0000-4000-8000-000000050003", "Mei Waiting", {
  status: "assigned",
  payment_intent_id: "pi_3",
  assigned_at: ago(0.5),
});
const ahead = (days: number) => new Date(Date.now() + days * DAY).toISOString();
const WAITING_ASSIST = row("00000000-0000-4000-8000-000000050004", "Mei Assist", {
  status: "awaiting_payment",
  source: "staff_assisted",
  order_id: "00000000-0000-4000-8000-0000000500aa",
  order_number: "MP-1",
  order: { status: "pending", paid_at: null, payment_link_sent_at: ago(1), payment_link_expires_at: ahead(5) },
});
const DROPPED_ONLINE = row("00000000-0000-4000-8000-000000050005", "Mei Online", { status: "expired" });

beforeEach(() => {
  h.query = "";
  window.history.replaceState(null, "", "/en-sg/settings/results");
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

type Extra = { count?: number; counts?: Record<string, number>; countsError?: string };
const page = (rows: unknown[], extra: Extra) => (
  <ResultsPage canEdit
    initialData={{
      responses: { ok: true, rows: rows as never, locations: [], count: extra.count ?? rows.length, limit: 200, offset: 0 },
      staff: { ok: true, rows: [] },
      counts: (extra.counts as never) ?? null,
      countsError: extra.countsError ?? null,
    }}
  />
);
const mount = async (query: string, rows: unknown[], extra: Extra = {}) => {
  h.query = query;
  window.history.replaceState(null, "", `/en-sg/settings/results${query ? `?${query}` : ""}`);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(page(rows, extra)));
};
const navigate = async (query: string, rows: unknown[], extra: Extra = {}) => {
  h.query = query;
  window.history.pushState(null, "", `/en-sg/settings/results${query ? `?${query}` : ""}`);
  await act(async () => root!.render(page(rows, extra)));
};

const activeTab = () => host.querySelector("[data-active-tab]")?.getAttribute("data-active-tab");
const selects = () => [...host.querySelectorAll<HTMLSelectElement>("select[data-select]")];
const searchBox = () => host.querySelector<HTMLInputElement>('input[placeholder^="Search"]')!;
const shownNames = () =>
  [...host.querySelectorAll("table tbody tr")].map((tr) => tr.textContent ?? "").map((t) => /(Newer Lim|Older Tan|Mei [A-Z][a-z]+)/.exec(t)?.[1]).filter(Boolean);
const url = () => window.location.pathname + window.location.search;

const setNative = (el: HTMLInputElement | HTMLSelectElement, value: string, event: string) => {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
  el.dispatchEvent(new Event(event, { bubbles: true }));
};

describe("Results view from the URL and back", () => {
  it("opens the tab, search and filters a link names", async () => {
    await mount("tab=waiting&q=mei&source=staff_assisted&order=has_order", [TO_DO_NEW, WAITING, WAITING_ASSIST, DROPPED_ONLINE]);
    expect(activeTab()).toBe("waiting");
    expect(searchBox().value).toBe("mei");
    expect(selects().map((s) => s.value)).toEqual(["staff_assisted", "has_order"]);
    expect(shownNames()).toEqual(["Mei Assist"]);
  });

  it("writes each change back to the URL, keeping the rest of the view", async () => {
    await mount("tab=waiting&q=mei&source=staff_assisted&order=has_order", [TO_DO_NEW, WAITING, WAITING_ASSIST, DROPPED_ONLINE]);
    await act(async () => (host.querySelector('[data-tab="dropped"]') as HTMLElement).click());
    expect(url()).toBe("/en-sg/settings/results?tab=dropped&q=mei&source=staff_assisted&order=has_order");

    await act(async () => setNative(selects()[0], "all", "change"));
    await act(async () => setNative(selects()[1], "all", "change"));
    expect(url()).toBe("/en-sg/settings/results?tab=dropped&q=mei");
    expect(shownNames()).toEqual(["Mei Online"]);

    await act(async () => setNative(searchBox(), "", "input"));
    expect(url()).toBe("/en-sg/settings/results?tab=dropped");
  });

  it("opens on To do when no tab is named, longest-waiting first", async () => {
    await mount("", [TO_DO_NEW, TO_DO_OLD, WAITING]);
    expect(activeTab()).toBe("to_do");
    expect(shownNames()).toEqual(["Older Tan", "Newer Lim"]);
  });

  it("opens on Waiting on customer when To do is empty", async () => {
    await mount("", [WAITING, DROPPED_ONLINE]);
    expect(activeTab()).toBe("waiting");
  });

  it("falls back to the opening tab on a tab it does not know", async () => {
    await mount("tab=shipped", [WAITING]);
    expect(activeTab()).toBe("waiting");
    await mount("tab=nonsense", [TO_DO_NEW]);
    expect(activeTab()).toBe("to_do");
  });

  it("says so, with a way to load them, when a tab's count is more than the rows listed", async () => {
    const more = Array.from({ length: 6 }, (_, n) =>
      row(`00000000-0000-4000-8000-0000000501${String(n).padStart(2, "0")}`, `Older Tan`, { status: "held", payment_intent_id: `pi_o${n}`, created_at: ago(5) }),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn((u: string) => {
        if (String(u).includes("queue-counts")) return new Promise(() => {});
        const offset = Number(new URL(String(u), "https://x.test").searchParams.get("offset"));
        const rows = offset === 0 ? [TO_DO_NEW] : more.slice(offset - 1);
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true, rows, locations: [], count: 7 }) });
      }),
    );
    await mount("", [TO_DO_NEW], { count: 7, counts: { to_do: 7, waiting: 0, done: 0, dropped: 0, archived: 0 } });
    expect(host.querySelector('[data-tab="to_do"]')!.textContent).toBe("To do7");
    expect(host.textContent).toContain("Showing 1 of 7 To do results. The rest are not loaded yet.");
    const loadAll = [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Load all")!;
    await act(async () => loadAll.click());
    for (let i = 0; i < 5; i++) await act(async () => {});
    expect(shownNames()).toHaveLength(7);
    expect(host.textContent).not.toContain("not loaded yet");
  });

  it("follows a navigation to another view while mounted, but not its own URL writes", async () => {
    await mount("tab=dropped", [TO_DO_NEW, WAITING, DROPPED_ONLINE]);
    expect(activeTab()).toBe("dropped");
    await act(async () => (host.querySelector('[data-tab="waiting"]') as HTMLElement).click());
    await navigate(window.location.search.slice(1), [TO_DO_NEW, WAITING, DROPPED_ONLINE]);
    expect(activeTab()).toBe("waiting");

    await navigate("tab=to_do", [TO_DO_NEW, WAITING, DROPPED_ONLINE]);
    expect(activeTab()).toBe("to_do");
    expect(shownNames()).toEqual(["Newer Lim"]);
  });

  it("says when the counts could not be read, rather than opening on Waiting from the loaded rows", async () => {
    await mount("", [WAITING], { count: 500, countsError: "boom" });
    expect(host.textContent).toContain("Couldn't count every Result");
    expect(activeTab()).toBe("to_do");
  });

  it("chooses the opening tab from the server's count, not only the loaded page", async () => {
    await mount("", [WAITING], { count: 500, counts: { to_do: 4, waiting: 1, done: 0, dropped: 0, archived: 0 } });
    expect(activeTab()).toBe("to_do");
  });
});
