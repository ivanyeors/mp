// @vitest-environment jsdom
import "@/components/block-editor/__tests__/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ResultDetailInitialData } from "../[id]/result-detail-client";

const h = vi.hoisted(() => ({ id: "b1", dock: [] as Array<{ id: string; onClick: () => void }> }));
vi.mock("@/components/ui/page-dock-actions", () => ({
  useMobileDockActions: (actions: Array<{ id: string; onClick: () => void }>) => {
    h.dock = actions;
  },
}));
vi.mock("@/lib/supabase/client", () => {
  const q: Record<string, unknown> = {};
  for (const m of ["from", "select", "or", "eq", "order"]) q[m] = () => q;
  q.then = (resolve: (v: unknown) => unknown) => resolve({ data: [], error: null });
  return { supabaseClient: q };
});
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ lang: "en-US", id: h.id }),
  usePathname: () => `/en-US/settings/results/${h.id}`,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("next/dynamic", () => ({ default: () => () => null }));

const { default: ResultDetailPage } = await import("../[id]/result-detail-client");

const ANCHOR = "a1";
const BOLSTER = "b1";
const anchorAnswers = { name: "Mei Lin Tan", gender: "female", ageGroup: "45-54", shoulderLength: "43.18" };

const baseRow = {
  is_final: true,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
  order_id: null,
};

function bolsterPage(
  heightCm: number | null,
  paired: boolean,
  opts: { status?: string | null; orderSynced?: boolean } = {},
): ResultDetailInitialData {
  return {
    detail: {
      ok: true,
      response: {
        ...baseRow,
        id: BOLSTER,
        data: (heightCm != null ? { height_cm: heightCm, sleep_position: "side", notes: "Keep" } : { notes: "Keep" }) as never,
        status: opts.status === undefined ? "cancelled" : opts.status,
        product_type: opts.orderSynced ? null : "bolster",
        source: opts.orderSynced ? "online_bolster_customization" : "online_purchase",
        suggested_length: "medium",
        paired_build_id: paired ? ANCHOR : null,
      },
      order_number: null,
      order: null,
      suggestion: null,
      suggestion_missing: [],
      bolster: {
        height_cm: heightCm,
        sleep_position: heightCm != null ? "side" : null,
        band: heightCm != null ? "medium" : null,
        length: "medium",
        basis: heightCm != null ? "Height band medium + Side sleeping → Length medium" : null,
      },
      paired: paired
        ? { role: "anchor", id: ANCHOR, status: "held", tier: "premium", size: "M", answers: anchorAnswers }
        : null,
    },
    assignPrep: null,
    fillingItems: [],
    canEdit: true,
    fillingMix: null,
  };
}

function anchorPage(): ResultDetailInitialData {
  return {
    detail: {
      ok: true,
      response: {
        ...baseRow,
        id: ANCHOR,
        data: anchorAnswers,
        status: "cancelled",
        product_type: "pillow",
        suggested_size: "M",
        suggested_tier: "premium",
        paired_build_id: ANCHOR,
      },
      order_number: null,
      order: null,
      suggestion: null,
      suggestion_missing: ["sleep_position"],
      bolster: null,
      paired: {
        role: "companion",
        id: BOLSTER,
        status: "held",
        height_cm: 170,
        length: "medium",
        length_assigned: false,
        case_name: "Linen case",
        filling_template: "Bolster medium standard",
        pieces: 3,
      },
    },
    assignPrep: null,
    fillingItems: [],
    canEdit: true,
    fillingMix: null,
  };
}

let fetchMock: ReturnType<typeof vi.fn>;
let root: Root | null = null;
let host: HTMLElement;

beforeEach(() => {
  window.localStorage.clear();
  h.dock = [];
  fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  vi.unstubAllGlobals();
});

const mount = async (id: string, initialData: ResultDetailInitialData) => {
  h.id = id;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(<ResultDetailPage initialData={initialData} />));
};
const text = () => host.textContent ?? "";
const button = (label: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === label);

describe("an Mbolster's page", () => {
  it("shows the customer's height, band and length, never the pillow suggestion", async () => {
    await mount(BOLSTER, bolsterPage(170, false));
    expect(text()).toContain("Mbolster answers");
    expect(text()).toContain("170 cm");
    expect(text()).toContain("Height band medium");
    expect(text()).toContain("Side");
    expect(text()).not.toContain("No suggestion");
    expect(button("Refresh suggestion")).toBeUndefined();
    expect(host.querySelector("h1")?.parentElement?.textContent).toContain("Mbolster");
  });

  it("shows the height in feet and inches when inches is chosen", async () => {
    window.localStorage.setItem("results:measurement-unit", "in");
    await mount(BOLSTER, bolsterPage(170, false));
    expect(text()).toContain("5 ft 7 in");
    expect(text()).not.toContain("170 cm");
  });

  it("says the height is not recorded rather than leaving it blank", async () => {
    await mount(BOLSTER, bolsterPage(null, false));
    expect(text()).toContain("Height not recorded");
  });
});

describe("a Paired build's pages", () => {
  it("shows the companion the anchor's answers read-only, with a link to edit them there", async () => {
    await mount(BOLSTER, bolsterPage(170, true));
    expect(text()).toContain("These are the Mpillow's answers");
    expect(text()).toContain("Mei Lin Tan");
    expect(text()).toContain("45-54");
    expect(text()).toContain("43.18 cm");
    expect(host.querySelector("input[value='Mei Lin Tan']")).toBeNull();
    const current = host.querySelector("[aria-current='page']");
    expect(current?.textContent).toContain("Mbolster");
    const other = host.querySelector<HTMLAnchorElement>("nav[aria-label='Paired build'] a");
    expect(other?.textContent).toContain("Mpillow");
    expect(other?.getAttribute("href")).toContain(`/settings/results/${ANCHOR}`);
  });
  it("shows the anchor its Mbolster's summary with height, without leaving the page", async () => {
    await mount(ANCHOR, anchorPage());
    expect(host.querySelector("[aria-current='page']")?.textContent).toContain("Mpillow");
    expect(host.querySelector("h1")?.parentElement?.textContent).toContain("Mpillow Premium");
    for (const s of ["Linen case", "Bolster medium standard", "3 pieces", "170 cm", "Suggested length", "Assign the Mbolster"]) {
      expect(text()).toContain(s);
    }
    expect(text()).not.toContain("Open the Mbolster");
  });
});

const posts = () =>
  fetchMock.mock.calls.filter(
    (c) => String(c[0]) === "/api/mp-config/responses" && (c[1] as RequestInit | undefined)?.method === "POST",
  );

async function pressEverySave() {
  for (const b of [...host.querySelectorAll("button")].filter((b) => b.textContent?.trim() === "Save")) {
    await act(async () => b.click());
  }
  for (const action of h.dock.filter((a) => a.id === "save")) {
    await act(async () => action.onClick());
  }
}

describe("Save on an Mbolster's page", () => {
  it.each([
    ["an unpaired Mbolster", bolsterPage(170, false, { status: "held" })],
    ["a paired Mbolster", bolsterPage(170, true, { status: "held" })],
    ["a shop-order Mbolster", bolsterPage(165, false, { status: null, orderSynced: true })],
  ])("offers no measurements Save on %s, on desktop or in the phone dock", async (_name, page) => {
    await mount(BOLSTER, page);
    expect(button("Save")).toBeUndefined();
    expect(h.dock.map((a) => a.id)).not.toContain("save");
    await pressEverySave();
    expect(posts()).toHaveLength(0);
  });

  it("still saves an Mpillow's measurements, so the check above can see a Save", async () => {
    await mount(ANCHOR, anchorPage());
    expect(button("Save")).toBeDefined();
    expect(h.dock.map((a) => a.id)).toContain("save");
    await pressEverySave();
    expect(posts().length).toBeGreaterThan(0);
  });

  it("keeps Save assignment on a held Mbolster", async () => {
    await mount(BOLSTER, bolsterPage(170, false, { status: "held" }));
    expect(button("Save assignment")).toBeDefined();
  });
});

describe("Mbolster page layout", () => {
  it("shows the Mbolster answers above the Assignment card", async () => {
    await mount(BOLSTER, bolsterPage(170, true, { status: "held" }));
    const all = text();
    expect(all.indexOf("Mbolster answers")).toBeGreaterThan(-1);
    expect(all.indexOf("Mbolster answers")).toBeLessThan(all.indexOf("Assignment"));
    expect(all.indexOf("Mbolster answers")).toBeLessThan(all.indexOf("These are the Mpillow's answers"));
  });

  it("treats a shop-order Mbolster as an Mbolster: badge, answers and its own suggestion", async () => {
    await mount(BOLSTER, bolsterPage(165, false, { status: null, orderSynced: true }));
    expect(host.querySelector("h1")?.parentElement?.textContent).toContain("Mbolster");
    expect(text()).toContain("Mbolster answers");
    expect(text()).toContain("165 cm");
    expect(text()).not.toContain("No suggestion");
    expect(text()).not.toContain("Shoulder length");
  });
});
