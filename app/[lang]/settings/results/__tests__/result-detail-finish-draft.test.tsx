// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@/components/block-editor/__tests__/dom";

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "r1" }),
  usePathname: () => "/en-sg/settings/results/r1",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: ReactNode }) => (
    <select value={value} onChange={(e) => onValueChange(e.target.value)}>
      <option value="" />
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: ReactNode }) => <option value={value}>{children}</option>,
}));
vi.mock("@/components/spatial/use-pillow-fit", () => ({
  usePillowFit: () => ({}),
  useBolsterFit: () => ({}),
  useItemMaps: () => ({ itemSubtypes: new Map(), itemSizes: new Map(), itemDims: new Map() }),
  useCut: () => ({ setCut: () => {}, onDiveChange: () => {} }),
}));
vi.mock("../[id]/filling-mix-workbench", () => ({
  FillingMixWorkbench: ({ notice, picker, packList }: { notice?: ReactNode; picker?: ReactNode; packList?: ReactNode }) => (
    <div>
      {notice}
      {picker}
      {packList}
    </div>
  ),
  WorkbenchTile: ({ title, aside }: { title: string; aside?: ReactNode }) => <section aria-label={title}>{aside}</section>,
}));

const { default: ResultDetailPage } = await import("../[id]/result-detail-client");

type Held = { url: string; method: string; answer: (body: unknown) => Promise<void> };
let held: Held[] = [];
beforeEach(() => {
  held = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(
      (url: string, init?: RequestInit) =>
        new Promise((resolve) => {
          held.push({
            url: String(url),
            method: init?.method ?? "GET",
            answer: (body) =>
              act(async () => {
                resolve({ ok: true, status: 200, json: async () => body });
              }),
          });
        }),
    ),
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


const mount = async (response: Record<string, unknown>, finishRequested = false) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <ResultDetailPage
        initialData={
          {
            detail: {
              response: {
                id: "r1",
                status: null,
                source: "manual",
                product_type: "pillow",
                suggested_size: null,
                suggested_tier: null,
                assigned_size: null,
                assigned_tier: null,
                suggested_length: null,
                assigned_length: null,
                filling_template_id: null,
                filling_fingerprint: null,
                recommendation_record: null,
                payment_intent_id: null,
                order_id: null,
                data: { name: "Walk in" },
                created_at: "2026-12-16T02:00:00Z",
                updated_at: "2026-12-16T02:00:00Z",
                ...response,
              },
              order_number: null,
              order: null,
              suggestion: null,
            },
            assignPrep: null,
            fillingItems: [],
            canEdit: true,
            fillingMix: null,
            finishRequested,
          } as never
        }
      />,
    ),
  );
};

const button = (text: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
const assignment = () => host.querySelector("#assignment");

describe("Result detail: finishing a Draft by hand", () => {
  it("offers Finish customisation… on a Draft, which opens the assignment panel", async () => {
    await mount({});
    expect(assignment()?.textContent).toContain("stopped before it was finished");
    expect(assignment()?.textContent).not.toContain("Filling mix");
    await act(async () => button("Finish customisation…")!.click());
    expect(assignment()?.textContent).toContain("Saving prices the build from Costings and keeps it in Dropped as Saved, not bought, emailing no one");
    expect(assignment()?.textContent).toContain("Filling mix");
    expect(held.some((c) => c.url.startsWith("/api/results/assign/prep?"))).toBe(true);
  });

  it("opens straight on the panel from the row menu, for an Mbolster too, with a length to choose", async () => {
    await mount({ product_type: "bolster" }, true);
    expect(button("Finish customisation…")).toBeUndefined();
    expect(assignment()?.textContent).toContain("Filling mix");
    expect(held.some((c) => c.url.includes("productType=bolster") && c.url.includes("length=medium"))).toBe(true);
  });

  it.each([
    ["an Assist link Draft", { source: "staff_assisted" }],
    ["a Partner-assisted Draft", { attribution_source: "assist" }],
    ["a Saved, not bought Result, which already has the assignment panel", { status: "held" }],
  ])("is not offered on %s", async (_why, response) => {
    await mount(response, true);
    expect(button("Finish customisation…")).toBeUndefined();
    expect(assignment()?.textContent ?? "").not.toContain("Finish customisation");
  });
});
