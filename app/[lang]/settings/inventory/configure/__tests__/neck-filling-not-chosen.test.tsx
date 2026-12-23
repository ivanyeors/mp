// @vitest-environment jsdom
import { byLabel, click, settle, typeField, until } from "@/components/block-editor/__tests__/dom";
import { act, lazy, Suspense, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;

const tables: Record<string, Row[]> = {
  items: [
    { id: 60, category: "filling", name: "6D+", size: "S", subtype: null, is_active: true },
    { id: 62, category: "accessories", name: "Cervical Neck Support", size: "M", subtype: null, is_active: true },
  ],
  pillow_products: [{ id: 11, size: "M", kind: "premium", default_filling_template_id: null }],
  bom_lines: [],
  bolster_length_config: [],
};
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), message: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ card: "premium-M" }),
  usePathname: () => "/en-sg/settings/inventory/configure/premium-M",
  notFound: () => {
    throw new Error("notFound");
  },
}));
vi.mock("next/dynamic", () => ({
  default: (load: () => Promise<ComponentType<Row>>) => {
    const Lazy = lazy(() => load().then((c) => ({ default: c })));
    return function Loaded(props: Row) {
      return (
        <Suspense fallback={null}>
          <Lazy {...props} />
        </Suspense>
      );
    };
  },
}));
vi.mock("@/lib/supabase/client", () => {
  const from = (table: string) => {
    const builder = {
      select: () => builder,
      eq: () => builder,
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve({ data: structuredClone(tables[table] ?? []), error: null }).then(ok, no),
    };
    return builder;
  };
  return { supabaseClient: { from } };
});

const { default: ConfigureCardPage } = await import("../[card]/page");
const { PageCanEditProvider } = await import("@/components/settings/page-can-edit");

const piece = (made_of_item_id: number | null) => ({
  section: "center",
  sub_section: "front",
  slot: 1,
  item_id: 62,
  row_index: 0,
  insert_order: null,
  offset_x_mm: null,
  offset_y_mm: null,
  made_of_item_id,
});
const writes: Array<{ url: string; method: string; body: Row }> = [];
let root: Root;

beforeEach(async () => {
  writes.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method !== "GET") writes.push({ url, method, body: JSON.parse(String(init!.body)) });
      const id = Number(/templates\/(\d+)$/.exec(url)?.[1]);
      const json = id
        ? { template: { id, name: id === 1 ? "Open" : "Chosen", is_active: true }, keys: ["M"], lines: [], placements: [piece(id === 1 ? null : 60)] }
        : url.includes("role=filling")
          ? {
              templates: [
                { id: 1, name: "Open", notes: null, is_active: true },
                { id: 2, name: "Chosen", notes: null, is_active: true },
              ],
              neckFillingNotChosen: [1],
            }
          : { ok: true, templates: [], entries: [] };
      return { ok: true, json: async () => json };
    }),
  );
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root.render(
      <PageCanEditProvider canEdit>
        <ConfigureCardPage />
      </PageCanEditProvider>,
    ),
  );
  await settle(50);
  const tab = await until(() => [...document.querySelectorAll<HTMLElement>("[role=tab]")].find((t) => /filling/i.test(t.textContent ?? "")));
  await act(async () => void tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 })));
  await until(() => named("Open"));
});
afterEach(async () => {
  act(() => root.unmount());
  await settle();
  document.body.innerHTML = "";
  localStorage.clear();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const named = (name: string) => [...document.querySelectorAll<HTMLElement>("td button")].find((b) => b.textContent === name);
const marks = (el: ParentNode) => el.querySelectorAll("[data-filling-not-chosen]").length;
const packList = () => until(() => [...document.querySelectorAll("table")].find((t) => t.textContent?.startsWith("FillingCount") && t.querySelector("tbody tr td:nth-child(2)")));

describe("Configure, a recipe whose Neck support has no filling chosen", () => {
  it("is marked in the list, and one that has it is not", () => {
    expect(marks(named("Open")!.closest("td")!)).toBe(1);
    expect(marks(named("Chosen")!.closest("td")!)).toBe(0);
  });

  it("opens and says filling not chosen; saving it is refused before anything is sent", async () => {
    await click(named("Open")!);
    const pack = await packList();
    expect(pack.textContent).toContain("Neck M · filling not chosen");
    expect(marks(pack)).toBe(1);

    await click(byLabel("Save filling template")!);
    await settle(20);
    expect(toast.error).toHaveBeenCalledWith("Choose which filling the Cervical Neck Support is made of.");
    expect(writes).toEqual([]);
  });

  it("the one that has its filling saves, with the choice in it", async () => {
    await click(named("Chosen")!);
    expect((await packList()).textContent).toContain("Neck M · 6D+ S");
    typeField(document.querySelector<HTMLInputElement>('input[placeholder="Filling template name"]')!, "Chosen again");
    const acceptOverCells = () => true;
    vi.stubGlobal("confirm", acceptOverCells);
    await click(byLabel("Save filling template")!);
    await settle(20);
    expect(writes.map((w) => w.method)).toEqual(["PUT"]);
    expect(writes[0].body.placements).toEqual([piece(60)]);
  });
});
