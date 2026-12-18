// @vitest-environment jsdom
import "@/components/block-editor/__tests__/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let pathname = "/en-sg/settings";
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push: () => {}, replace, refresh: () => {}, prefetch: () => {} }),
}));

const { SettingsSidebarNav } = await import("./settings-sidebar-nav");
const { announceResultsChanged } = await import("@/lib/results/results-changed");

const permissions = ["results", "customers", "orders"] as const;
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  pathname = "/en-sg/settings";
  replace.mockClear();
  fetchMock = vi.fn(async (url: string) => ({
    ok: true,
    status: 200,
    json: async () =>
      String(url).includes("/api/admin/context")
        ? { signedIn: true, permissions: [...permissions] }
        : String(url).includes("queue-counts")
          ? { ok: true, counts: { to_do: 0, waiting: 1, done: 0, dropped: 0, archived: 0 } }
          : { counts: null },
  }));
  vi.stubGlobal("fetch", fetchMock);
});

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  vi.unstubAllGlobals();
});

const render = () =>
  root!.render(
    <SettingsSidebarNav initialAuth={{ signedIn: true, permissions: [...permissions] }}>
      <p>page</p>
    </SettingsSidebarNav>,
  );
const settle = async () => {
  for (let i = 0; i < 5; i++) await act(async () => {});
};
const count = (part: string) => fetchMock.mock.calls.filter((c) => String(c[0]).includes(part)).length;

describe("badge reads per navigation", () => {
  it("reads each badge once on mount and once per navigation", async () => {
    root = createRoot(document.createElement("div"));
    await act(async () => render());
    await settle();
    expect(count("/api/admin/context")).toBe(0);
    expect(count("queue-counts")).toBe(1);
    expect(count("followup-counts")).toBe(1);

    pathname = "/en-sg/settings/orders";
    await act(async () => render());
    await settle();
    expect(count("/api/admin/context")).toBe(1);
    expect(count("queue-counts")).toBe(2);
    expect(count("followup-counts")).toBe(2);
  });

  it("still reads the badges after a navigation that drops the permission, and stops", async () => {
    root = createRoot(document.createElement("div"));
    await act(async () => render());
    await settle();
    fetchMock.mockImplementation(async (url: string) => ({
      ok: true,
      status: 200,
      json: async () =>
        String(url).includes("/api/admin/context") ? { signedIn: true, permissions: ["orders"] } : { counts: null },
    }));
    pathname = "/en-sg/settings/orders";
    await act(async () => render());
    await settle();
    expect(count("queue-counts")).toBe(2);
    pathname = "/en-sg/settings/inventory";
    await act(async () => render());
    await settle();
    expect(count("queue-counts")).toBe(2);
  });
});

describe("session changes", () => {
  const host = () => document.body.lastElementChild as HTMLElement;
  const link = (href: string) => host().querySelector(`a[href="/en-sg${href}"]`);
  const renderAuth = (auth: { signedIn: boolean; permissions: string[] }) =>
    root!.render(
      <SettingsSidebarNav initialAuth={auth as never}>
        <p>page</p>
      </SettingsSidebarNav>,
    );
  const mountHere = async () => {
    const el = document.createElement("div");
    document.body.append(el);
    root = createRoot(el);
    await act(async () => render());
    await settle();
  };
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("follows the server layout when it sends other permissions or a signed-out session", async () => {
    await mountHere();
    expect(link("/settings/results")).not.toBeNull();

    await act(async () => renderAuth({ signedIn: true, permissions: ["orders"] }));
    await settle();
    expect(link("/settings/results")).toBeNull();
    expect(link("/settings/orders")).not.toBeNull();

    await act(async () => renderAuth({ signedIn: false, permissions: [] }));
    await settle();
    expect(host().textContent).not.toContain("page");
    expect(replace).toHaveBeenLastCalledWith(`/en-sg/account/login?next=${encodeURIComponent("/en-sg/settings")}`);
  });

  it("sends Staff to the Admin Panel home when the refetch after a navigation drops that page", async () => {
    await mountHere();
    fetchMock.mockImplementation(async (url: string) => ({
      ok: true,
      status: 200,
      json: async () =>
        String(url).includes("/api/admin/context") ? { signedIn: true, permissions: ["results"] } : { counts: null },
    }));
    pathname = "/en-sg/settings/orders";
    await act(async () => render());
    await settle();
    expect(replace.mock.calls).toEqual([["/en-sg/settings?denied=orders"]]);
  });

  it("sends Staff away from the first page loaded when the server's session lacks it", async () => {
    pathname = "/en-sg/settings/costings";
    await mountHere();
    expect(replace.mock.calls).toEqual([["/en-sg/settings?denied=costings"]]);
  });

  it("sends Staff away when the server layout drops the current page's permission", async () => {
    pathname = "/en-sg/settings/costings";
    const el = document.createElement("div");
    document.body.append(el);
    root = createRoot(el);
    await act(async () => renderAuth({ signedIn: true, permissions: ["costings", "orders"] }));
    await settle();
    expect(replace).not.toHaveBeenCalled();

    await act(async () => renderAuth({ signedIn: true, permissions: ["orders"] }));
    await settle();
    expect(replace.mock.calls).toEqual([["/en-sg/settings?denied=costings"]]);
  });

  it("stays on the page when the refetch after a navigation still grants it", async () => {
    await mountHere();
    pathname = "/en-sg/settings/orders";
    await act(async () => render());
    await settle();
    expect(count("/api/admin/context")).toBe(1);
    expect(replace).not.toHaveBeenCalled();
  });
});

const pills = (entry: Element) =>
  [...entry.parentElement!.querySelectorAll('[data-sidebar="menu-badge"] [data-badge-tone]')].map((p) => ({
    tone: p.getAttribute("data-badge-tone"),
    count: p.textContent,
    title: p.getAttribute("title"),
    className: p.className,
  }));

describe("Orders needing attention", () => {
  const answer = (attention: number, newOrders = 0) =>
    fetchMock.mockImplementation(async (url: string) => ({
      ok: true,
      status: 200,
      json: async () =>
        String(url).includes("attention-count")
          ? { ok: true, count: attention, new_count: newOrders }
          : { counts: null },
    }));
  const mount = async () => {
    const el = document.createElement("div");
    document.body.append(el);
    root = createRoot(el);
    await act(async () => render());
    await settle();
    return el;
  };
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("puts a red count of paid Orders needing attention on Orders, linking to the filtered list", async () => {
    answer(2);
    const el = await mount();
    expect(count("/api/shop/orders/attention-count")).toBe(1);
    const orders = el.querySelector<HTMLAnchorElement>('a[href="/en-sg/settings/orders?attention=paid"]');
    expect(orders).not.toBeNull();
    const [badge, ...rest] = pills(orders!);
    expect(rest).toEqual([]);
    expect(badge).toMatchObject({ tone: "urgent", count: "2", title: "2 paid orders need attention" });
    expect(badge.className).toContain("bg-red-100");
  });

  it("puts a brand count of new Orders on Orders, linking to the Confirmed ones", async () => {
    answer(0, 4);
    const el = await mount();
    const orders = el.querySelector<HTMLAnchorElement>('a[href="/en-sg/settings/orders?status=confirmed"]');
    expect(orders).not.toBeNull();
    const [badge, ...rest] = pills(orders!);
    expect(rest).toEqual([]);
    expect(badge).toMatchObject({ tone: "brand", count: "4", title: "4 new orders, status not changed yet" });
    expect(badge.className).toContain("badge-brand");
    expect(badge.className).not.toContain("bg-red-100");
  });

  it("shows both counts, new first, and links to the new Orders", async () => {
    answer(1, 1);
    const el = await mount();
    expect(el.querySelector('a[href="/en-sg/settings/orders?attention=paid"]')).toBeNull();
    const orders = el.querySelector<HTMLAnchorElement>('a[href="/en-sg/settings/orders?status=confirmed"]');
    expect(pills(orders!).map(({ tone, count, title }) => ({ tone, count, title }))).toEqual([
      { tone: "brand", count: "1", title: "1 new order, status not changed yet" },
      { tone: "urgent", count: "1", title: "1 paid order needs attention" },
    ]);
  });

  it("shows no count, and the plain link, when none need attention", async () => {
    answer(0);
    const el = await mount();
    expect(el.querySelector('a[href="/en-sg/settings/orders?attention=paid"]')).toBeNull();
    const orders = el.querySelector('a[href="/en-sg/settings/orders"]');
    expect(orders!.parentElement!.querySelector('[data-sidebar="menu-badge"]')).toBeNull();
  });

  it("keeps the last count when a read fails, rather than showing none", async () => {
    answer(2);
    const el = await mount();
    fetchMock.mockImplementation(async (url: string) =>
      String(url).includes("/api/admin/context")
        ? { ok: true, status: 200, json: async () => ({ signedIn: true, permissions: [...permissions] }) }
        : { ok: false, status: 500, json: async () => ({ error: "boom" }) },
    );
    pathname = "/en-sg/settings/customers";
    await act(async () => render());
    await settle();
    expect(count("/api/shop/orders/attention-count")).toBe(2);
    const orders = el.querySelector('a[href="/en-sg/settings/orders?attention=paid"]');
    expect(orders?.parentElement?.querySelector('[data-sidebar="menu-badge"]')?.textContent).toBe("2");
  });

  it("re-reads the count on each navigation", async () => {
    answer(1);
    await mount();
    pathname = "/en-sg/settings/orders";
    await act(async () => render());
    await settle();
    expect(count("/api/shop/orders/attention-count")).toBe(2);
  });

  it("does not read it without the orders permission", async () => {
    answer(3);
    const el = document.createElement("div");
    document.body.append(el);
    root = createRoot(el);
    await act(async () =>
      root!.render(
        <SettingsSidebarNav initialAuth={{ signedIn: true, permissions: ["results"] }}>
          <p>page</p>
        </SettingsSidebarNav>,
      ),
    );
    await settle();
    expect(count("/api/shop/orders/attention-count")).toBe(0);
  });
});

describe("Results to do", () => {
  const answer = (counts: Record<string, number>) =>
    fetchMock.mockImplementation(async (url: string) => ({
      ok: true,
      status: 200,
      json: async () => (String(url).includes("queue-counts") ? { ok: true, counts } : { counts: null }),
    }));
  const mount = async () => {
    const el = document.createElement("div");
    document.body.append(el);
    root = createRoot(el);
    await act(async () => render());
    await settle();
    return el;
  };
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("shows the To do count on the brand fill, linking to the To do tab", async () => {
    answer({ to_do: 3, waiting: 5, done: 40, dropped: 12, archived: 2 });
    const el = await mount();
    const results = el.querySelector<HTMLAnchorElement>('a[href="/en-sg/settings/results?tab=to_do"]');
    expect(results).not.toBeNull();
    const [badge, ...rest] = pills(results!);
    expect(rest).toEqual([]);
    expect(badge).toMatchObject({ tone: "brand", count: "3", title: "3 Results to do" });
    expect(badge.className).toContain("badge-brand");
    expect(badge.className).not.toContain("bg-red-100");
  });

  it("shows no count, and the plain link, when To do is empty even if others wait", async () => {
    answer({ to_do: 0, waiting: 5, done: 40, dropped: 12, archived: 2 });
    const el = await mount();
    expect(el.querySelector('a[href="/en-sg/settings/results?tab=to_do"]')).toBeNull();
    const results = el.querySelector('a[href="/en-sg/settings/results"]');
    expect(results!.parentElement!.querySelector('[data-sidebar="menu-badge"]')).toBeNull();
  });
});

describe("Results to do, kept fresh", () => {
  const answer = (toDo: number) =>
    fetchMock.mockImplementation(async (url: string) =>
      String(url).includes("queue-counts")
        ? { ok: true, status: 200, json: async () => ({ ok: true, counts: { to_do: toDo, waiting: 0, done: 0, dropped: 0, archived: 0 } }) }
        : { ok: true, status: 200, json: async () => ({ counts: null }) },
    );
  const badge = (el: HTMLElement) =>
    el.querySelector('a[href="/en-sg/settings/results?tab=to_do"]')?.parentElement?.querySelector('[data-sidebar="menu-badge"]')?.textContent;
  const mount = async () => {
    const el = document.createElement("div");
    document.body.append(el);
    root = createRoot(el);
    await act(async () => render());
    await settle();
    return el;
  };
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("keeps the last count when a read fails, rather than showing nothing to do", async () => {
    answer(3);
    const el = await mount();
    expect(badge(el)).toBe("3");
    fetchMock.mockImplementation(async (url: string) =>
      String(url).includes("/api/admin/context")
        ? { ok: true, status: 200, json: async () => ({ signedIn: true, permissions: [...permissions] }) }
        : { ok: false, status: 500, json: async () => ({ error: "boom" }) },
    );
    pathname = "/en-sg/settings/orders";
    await act(async () => render());
    await settle();
    expect(count("queue-counts")).toBe(2);
    expect(badge(el)).toBe("3");
  });

  it("re-reads when the Results page says a Result changed", async () => {
    answer(3);
    const el = await mount();
    answer(2);
    await act(async () => announceResultsChanged());
    await settle();
    expect(count("queue-counts")).toBe(2);
    expect(badge(el)).toBe("2");
  });
});
