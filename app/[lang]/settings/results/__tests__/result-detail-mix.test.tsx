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
vi.mock("next/dynamic", () => ({
  default: () =>
    function XrayStub(p: { pillowSize?: string; placements?: Array<Record<string, unknown>>; onPlacementsChange?: (next: unknown) => void }) {
      if (!p.pillowSize) return null;
      return (
        <button type="button" data-change-filling onClick={() => p.onPlacementsChange?.(p.placements!.map((q) => ({ ...q, madeOfItemId: 60 })))} />
      );
    },
}));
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
  usePillowFit: () => ({ cells: [] }),
  useBolsterFit: () => ({}),
  useItemMaps: () => ({ itemSubtypes: new Map(), itemSizes: new Map(), itemDims: new Map() }),
  useCut: () => ({ setCut: () => {}, onDiveChange: () => {} }),
}));
vi.mock("../[id]/filling-mix-workbench", () => ({
  FillingMixWorkbench: ({ notice, picker, packList, xray, actions }: Record<"notice" | "picker" | "packList" | "xray" | "actions", ReactNode>) => (
    <div>
      {notice}
      {picker}
      {xray}
      {actions}
      {packList}
    </div>
  ),
  WorkbenchTile: ({ title, aside, children }: { title: string; aside?: ReactNode; children?: ReactNode }) => (
    <>
      <div aria-label={title}>{aside}</div>
      {children}
    </>
  ),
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

const response = (over: Record<string, unknown> = {}) => ({
  id: "r1",
  status: "held",
  product_type: "pillow",
  order_id: null,
  suggested_size: "M",
  suggested_tier: "basic",
  assigned_size: null,
  assigned_tier: null,
  suggested_length: null,
  assigned_length: null,
  filling_template_id: null,
  filling_fingerprint: null,
  recommendation_record: null,
  data: null,
  created_at: "2026-11-01T02:00:00Z",
  updated_at: "2026-11-01T02:00:00Z",
  ...over,
});

const prep = (size: string, id: number, extra: Array<{ id: number; name: string }> = []) => ({
  productLines: [],
  defaultFillingTemplate: { id, name: `${size} default`, preview: [] },
  hintSource: "default",
  fillingTemplates: [{ id, name: `${size} default` }, ...extra],
});

const noDefault = (size: string, id: number) => ({
  productLines: [],
  defaultFillingTemplate: null,
  hintSource: "default",
  fillingTemplates: [{ id, name: `${size} firm` }],
});

const pieces = (n: number) => ({
  lines: [],
  placements: Array.from({ length: n }, (_, i) => ({ section: "center", sub_section: "middle", slot: i, item_id: 1 })),
  template: { notes: "" },
  colorOverrides: [],
});

const savedMix = (n: number) => ({
  productType: "pillow",
  placements: Array.from({ length: n }, (_, i) => ({ section: "center", sub_section: "middle", slot: i, item_id: 1 })),
  items: [],
  colorOverrides: [],
});

const mount = async (fillingMix: unknown = null, fillingItems: unknown[] = [], over: Record<string, unknown> = {}) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <ResultDetailPage
        initialData={
          {
            detail: { response: response(over), order_number: null, order: null, suggestion: null },
            assignPrep: prep("M", 10, [
              { id: 11, name: "M firm" },
              { id: 12, name: "M soft" },
            ]),
            fillingItems,
            canEdit: true,
            fillingMix,
          } as never
        }
      />,
    ),
  );
};

const selectWith = (option: string) =>
  [...host.querySelectorAll("select")].find((s) => [...s.options].some((o) => o.value === option))!;
const sizeSelect = () => selectWith("XL");
const templateSelect = () => [...host.querySelectorAll("select")].find((s) => [...s.options].some((o) => /default/.test(o.text)))!;
const choose = (el: HTMLSelectElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
const preview = (id: number) => held.find((h) => h.url === `/en-sg/settings/inventory/configure/templates/${id}`)!;
const prepFor = (size: string) => [...held].reverse().find((h) => h.url.startsWith("/api/results/assign/prep?") && h.url.includes(`size=${size}&`))!;
const packList = () => host.querySelector('[aria-label="Derived pack list"]')?.textContent;
const hint = () => [...host.querySelectorAll("p")].find((p) => /Size default|No default template|Loading the recommendation/.test(p.textContent ?? ""))?.textContent;

describe("Result detail: the assignment's size and filling template", () => {
  it("drops the old pick when the size changes, then seeds the new size's default", async () => {
    await mount();
    await preview(10).answer(pieces(1));
    expect(templateSelect().value).toBe("10");

    await choose(sizeSelect(), "L");
    expect(hint()).toBe("Loading the recommendation…");
    await prepFor("L").answer(prep("L", 20));

    expect(templateSelect().value).toBe("20");
    expect(hint()).toBe("Size default: L default");
  });

  it("shows S's templates when L's slower prep answers after S's", async () => {
    await mount();
    await preview(10).answer(pieces(1));
    await choose(sizeSelect(), "L");
    await choose(sizeSelect(), "S");
    const forL = prepFor("L");
    const forS = prepFor("S");

    await forS.answer(prep("S", 30));
    await forL.answer(prep("L", 20));

    expect(hint()).toBe("Size default: S default");
    expect(templateSelect().value).toBe("30");
  });

  it("keeps the new size's mix when the old size's template answers last", async () => {
    await mount();
    await choose(sizeSelect(), "L");
    await prepFor("L").answer(prep("L", 20));

    await preview(20).answer(pieces(3));
    await preview(10).answer(pieces(1));

    expect(packList()).toBe("3 pieces");
  });

  it("drops the old size's template preview when it answers after the size changed", async () => {
    await mount();
    await choose(sizeSelect(), "L");
    await preview(10).answer(pieces(1));
    await prepFor("L").answer(noDefault("L", 21));

    expect(packList()).toBe("0 pieces");
  });

  it("drops the old size's template preview when a re-read after Save brings a new size", async () => {
    await mount();
    const save = [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Save")!;
    await act(async () => save.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    await held.find((h) => h.method === "POST" && h.url === "/api/mp-config/responses")!.answer({ ok: true });
    await held
      .find((h) => h.url === "/api/mp-config/responses/r1")!
      .answer({ ok: true, response: response({ suggested_size: "L" }), suggestion: null });
    await prepFor("L").answer(noDefault("L", 21));
    await preview(10).answer(pieces(1));

    expect(sizeSelect().value).toBe("L");
    expect(packList()).toBe("0 pieces");
  });

  it("drops a picked template's preview when the size goes to L and back to M before it answers", async () => {
    await mount();
    await preview(10).answer(pieces(1));
    await choose(templateSelect(), "12");
    await choose(sizeSelect(), "L");
    await choose(sizeSelect(), "M");
    await prepFor("M").answer(noDefault("M", 21));
    await preview(12).answer(pieces(3));

    expect(packList()).toBe("0 pieces");
  });

  it("keeps the saved mix restored while a picked template's preview is still on its way", async () => {
    await mount(savedMix(2));
    await preview(10).answer(pieces(1));
    await choose(templateSelect(), "11");
    await preview(11).answer(pieces(4));
    expect(packList()).toBe("4 pieces");

    await choose(templateSelect(), "12");
    const back = [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Back to the saved mix")!;
    await act(async () => back.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    await preview(12).answer(pieces(3));

    expect(packList()).toBe("2 pieces");
  });

  it("keeps the template picked last when an earlier pick answers last", async () => {
    await mount();
    await preview(10).answer(pieces(1));
    await choose(templateSelect(), "11");
    await choose(templateSelect(), "12");

    await preview(12).answer(pieces(3));
    await preview(11).answer(pieces(2));

    expect(templateSelect().value).toBe("12");
    expect(packList()).toBe("3 pieces");
  });

  it("keeps a saved mix when the size changes", async () => {
    await mount(savedMix(2));
    await preview(10).answer(pieces(1));
    expect(packList()).toBe("2 pieces");

    await choose(sizeSelect(), "L");
    await prepFor("L").answer(prep("L", 20));
    await preview(20).answer(pieces(4));

    expect(packList()).toBe("2 pieces");
  });

  it("drops the old pick when a re-read after Save brings a new size", async () => {
    await mount();
    await preview(10).answer(pieces(1));

    const save = [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Save")!;
    await act(async () => save.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    await held.find((h) => h.method === "POST" && h.url === "/api/mp-config/responses")!.answer({ ok: true });
    await held
      .find((h) => h.url === "/api/mp-config/responses/r1")!
      .answer({ ok: true, response: response({ suggested_size: "L", filling_template_id: 10 }), suggestion: null });
    await prepFor("L").answer(prep("L", 20));

    expect(sizeSelect().value).toBe("L");
    expect(templateSelect().value).toBe("20");
  });
});

describe("Result detail: the filling a Neck support is made of", () => {
  const NECK = 62;
  const items = [
    { id: 60, name: "6D+", subtype: null, size: "S", label: "6D+ S" },
    { id: 67, name: "6D", subtype: null, size: "S", label: "6D S" },
    { id: NECK, name: "Cervical Neck Support", subtype: null, size: "M", label: "Cervical Neck Support M" },
  ];
  const neck = (made_of_item_id: number | null) => ({ section: "center", sub_section: "middle", slot: 1, item_id: NECK, made_of_item_id });
  const recipe = (madeOf: number | null) => ({ ...pieces(0), placements: [neck(madeOf)] });
  const saved = (madeOf: number | null) => ({ productType: "pillow", placements: [neck(madeOf)], items: [], colorOverrides: [] });
  const PREMIUM = { suggested_tier: "premium" };
  const asked = () => host.querySelector("[data-neck-filling-answers]");
  const reason = () => host.querySelector("[data-neck-filling-reason]")?.textContent ?? null;
  const button = (text: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === text)!;
  const click = (el: Element) => act(async () => void el.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  const sent = (path: string) => {
    const call = (fetch as unknown as { mock: { calls: [string, RequestInit?][] } }).mock.calls.find(([url]) => url === path)!;
    return JSON.parse(String(call[1]!.body)) as { fillingTemplateId: number; placements: { made_of_item_id: number | null }[] };
  };

  it("a recipe that lands only suggests it, and Save assignment waits for the answer", async () => {
    await mount(null, items, PREMIUM);
    await preview(10).answer(recipe(60));
    expect(asked()!.textContent).toContain("6D+ S suggested");
    expect(reason()).toBe("Choose the filling of Neck M (center middle) to save.");
    expect(button("Save assignment").disabled).toBe(true);

    await click(button("Use 6D+ S"));
    expect(asked()).toBeNull();
    expect(button("Save assignment").disabled).toBe(false);
    await click(button("Save assignment"));
    expect(sent("/api/results/r1/assign")).toMatchObject({ fillingTemplateId: 10, placements: [{ made_of_item_id: 60 }] });
  });

  it("a saved mix opened again shows its answer, and a recipe loaded over it asks", async () => {
    await mount(saved(67), items, PREMIUM);
    expect(asked()).toBeNull();
    await choose(templateSelect(), "11");
    await preview(11).answer(recipe(60));
    expect(asked()!.textContent).toContain("6D+ S suggested");
    expect(button("Save assignment").disabled).toBe(true);
  });

  it("a mix saved with none asks with no suggestion", async () => {
    await mount(saved(null), items, PREMIUM);
    expect([...asked()!.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Choose filling"]);
  });

  it("a change of filling alone turns Save mix on, and is what is saved", async () => {
    await mount(saved(67), items, { ...PREMIUM, status: null });
    expect(button("Mix saved").disabled).toBe(true);
    await click(host.querySelector("[data-change-filling]")!);
    expect(button("Save mix").disabled).toBe(false);
    await click(button("Save mix"));
    expect(sent("/api/results/r1/filling-mix").placements).toEqual([expect.objectContaining({ item_id: NECK, made_of_item_id: 60 })]);
  });

  describe("on a Basic pillow, where no neck support is allowed", () => {
    const BASIC = { suggested_tier: "basic" };
    const PREMIUM_ONLY = "A Cervical Neck Support is for premium pillows only";

    it.each([
      ["a recipe that lands", async () => {
        await mount(null, items, BASIC);
        await preview(10).answer(recipe(60));
      }],
      ["a saved mix with none chosen", () => mount(saved(null), items, BASIC)],
      ["a saved mix with one chosen", () => mount(saved(67), items, BASIC)],
    ])("%s says why it cannot be saved, asks nothing, and saves once the neck support is out", async (_name, start) => {
      await start();
      expect(asked()).toBeNull();
      expect(reason()).toContain(PREMIUM_ONLY);
      expect(reason()).not.toContain("Choose the filling");
      expect(button("Save assignment").disabled).toBe(true);

      await click(host.querySelector('[aria-label^="Remove all Neck M"], [aria-label^="Remove all Cervical"]')!);
      expect(reason()).toBeNull();
      expect(button("Save assignment").disabled).toBe(false);
    });
  });
});
