// @vitest-environment jsdom
import { settle, until } from "@/components/block-editor/__tests__/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CustomerPillowView } from "@/lib/customer-pillow/view";
import { draftRowsToPillowPlacements, type PillowDraftRow, type PillowPlacement } from "@/lib/spatial-fillings/core";

const h = vi.hoisted(() => ({ placements: [] as unknown[], change: null as null | ((next: unknown[]) => void) }));

vi.mock("next/dynamic", () => ({
  default: () =>
    function XrayStub(p: { pillowSize?: string; placements: unknown[]; onPlacementsChange?: (next: unknown[]) => void }) {
      if (p.pillowSize) {
        h.placements = p.placements;
        h.change = p.onPlacementsChange ?? null;
      }
      return null;
    },
}));
vi.mock("@/components/spatial/use-pillow-fit", () => ({
  usePillowFit: () => null,
  useCut: () => ({ setCut: () => undefined, onDiveChange: () => undefined }),
  useItemMaps: () => ({ itemSubtypes: new Map(), itemSizes: new Map(), itemDims: new Map() }),
}));
vi.mock("@/components/spatial/xray-fit-banner", () => ({ confirmSaveWithOverCells: () => true }));
vi.mock("@/components/spatial/xray-section-dock", () => ({ XraySectionDock: () => null }));
vi.mock("@/components/spatial/insert-order-list", () => ({ InsertOrderList: () => null }));

const { mixChanges, pillowBase, ReadjustDialog } = await import("../customer-pillow-readjust");
const { readDraft, writeDraft } = await import("@/lib/editor-drafts");

const NECK = 62;
const items = [
  { id: 60, name: "6D+", subtype: null, size: "S", category: "filling" },
  { id: 67, name: "6D", subtype: null, size: "S", category: "filling" },
  { id: NECK, name: "Cervical Neck Support", subtype: null, size: "M", category: "accessories" },
];
const neck = (made_of_item_id: number | null) => ({
  section: "center",
  sub_section: "middle",
  slot: 1,
  item_id: NECK,
  row_index: 0,
  insert_order: null,
  offset_x_mm: null,
  offset_y_mm: null,
  made_of_item_id,
});
const pillow = (madeOf: number | null, from: "recipe" | "readjusted" | "order"): CustomerPillowView =>
  ({
    sleeper: null,
    source: from === "order" ? "order" : "linked",
    size: "M",
    template: { id: 57, name: "Type-8", keys: ["M"] },
    link: from === "order" ? null : { linkedAt: "2026-12-01T00:00:00Z", linkedBy: null, readjusted: from === "readjusted" },
    placements: [from === "recipe" ? { ...neck(null), suggested_made_of_item_id: madeOf } : neck(madeOf)],
    items,
    colorOverrides: [],
    dimensionOverrides: undefined,
  }) as unknown as CustomerPillowView;

const KEY = "readjust-test";
let root: Root | null = null;
let posted: Array<{ placements: ReturnType<typeof neck>[]; fillingTemplateId: number | null }>;

const open = async (view: CustomerPillowView, catalog: typeof items | null = items) => {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <ReadjustDialog
        customerId="c-1"
        draftKey={KEY}
        pillow={view}
        open
        onOpenChange={() => undefined}
        onSaved={() => undefined}
        catalog={catalog}
        onCatalog={() => undefined}
      />,
    ),
  );
  await settle(20);
};
const button = (text: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === text) ?? null;
const click = async (el: HTMLElement | null) => {
  if (!el) throw new Error("Nothing to click.");
  await act(async () => el.click());
  await settle(20);
};
const asked = () => document.querySelector("[data-neck-filling-answers]");
const reason = () => document.querySelector("[data-neck-filling-reason]")?.textContent ?? null;
const save = () => button("Save re-adjustment")!;
const changes = () => [...document.querySelectorAll('section[aria-live="polite"] li')].map((li) => li.textContent);

beforeEach(() => {
  posted = [];
  window.localStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      posted.push(JSON.parse(String(init!.body)));
      return new Response(JSON.stringify({ ok: true, pillow: pillow(60, "readjusted") }), { status: 200 });
    }),
  );
});
afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  await settle();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("Re-adjust asks which filling a Neck support is made of", () => {
  it("a pillow still drawn from its recipe asks, and the recipe's filling is only offered", async () => {
    await open(pillow(60, "recipe"));
    expect(asked()!.textContent).toContain("6D+ S suggested");
    expect(reason()).toBe("Choose the filling of Neck M (center middle) to save.");
    expect(save().disabled).toBe(true);
    await click(button("Use 6D+ S"));
    expect(asked()).toBeNull();
    await click(save());
    expect(posted).toEqual([expect.objectContaining({ fillingTemplateId: 57, placements: [neck(60)] })]);
  });

  it.each(["readjusted", "order"] as const)("an answered pillow (%s) shows its answer and does not ask", async (from) => {
    await open(pillow(67, from));
    expect(asked()).toBeNull();
    expect(reason()).toBeNull();
    expect(h.placements).toEqual([expect.objectContaining({ madeOfItemId: 67 })]);
  });

  it("a change of filling alone can be saved, and is listed", async () => {
    await open(pillow(67, "readjusted"));
    expect(save().disabled).toBe(true);
    await act(async () => h.change!((h.placements as PillowPlacement[]).map((p) => ({ ...p, madeOfItemId: 60 }))));
    expect(changes()).toEqual(["Neck M6D S → 6D+ S"]);
    expect(save().disabled).toBe(false);
  });

  it("a draft kept before the question was asked comes back unanswered, and cannot be saved", async () => {
    const before = [{ section: "center", subSection: "middle", slot: 1, itemId: NECK, row: 0 }] as PillowPlacement[];
    const old = Object.fromEntries(Object.entries(neck(null)).filter(([k]) => k !== "made_of_item_id"));
    writeDraft(KEY, { base: pillowBase("M", before), size: "M", placements: [old, { ...old, section: "left", item_id: 67 }] });
    await open(pillow(null, "recipe"));
    expect(h.placements).toHaveLength(2);
    expect(asked()).not.toBeNull();
    expect(save().disabled).toBe(true);
    await click(save());
    expect(posted).toEqual([]);
  });

  it("a draft of another pillow, restored by hand, still asks", async () => {
    writeDraft(KEY, { base: "another pillow", size: "M", placements: [neck(null)] });
    await open(pillow(67, "readjusted"));
    expect(asked()).toBeNull();
    await click(button("Restore it"));
    expect(asked()).not.toBeNull();
    expect(save().disabled).toBe(true);
  });

  it("asks for no filling while there is no list to choose from", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Could not load the fillings." }), { status: 500 })));
    await open(pillow(60, "recipe"), null);
    expect(asked()).toBeNull();
    expect(reason()).toBeNull();
    expect(document.body.textContent).toContain("Could not load the fillings.");
    expect(save().disabled).toBe(true);
  });

  it("keeps the suggestion in the draft beside the answers", async () => {
    await open(pillow(60, "recipe"));
    await act(async () =>
      h.change!([...(h.placements as PillowPlacement[]), { section: "left", subSection: "front", slot: 1, itemId: 67 }]),
    );
    const kept = await until(() => readDraft<{ placements: PillowDraftRow[] }>(KEY), 200);
    expect(draftRowsToPillowPlacements(kept.data.placements)[0]).toMatchObject({ itemId: NECK, suggestedMadeOfItemId: 60 });
    expect(kept.data.placements[0].made_of_item_id).toBeNull();
  });
});

describe("the change summary", () => {
  const at = (madeOfItemId?: number): PillowPlacement => ({ section: "center", subSection: "middle", slot: 1, itemId: NECK, madeOfItemId });

  const lines = (before: PillowPlacement[], after: PillowPlacement[]) =>
    mixChanges(before, after, items).map((c) => `${c.label}: ${c.from} → ${c.to}`);
  const loose: PillowPlacement = { section: "left", subSection: "front", slot: 1, itemId: 67 };

  it("names a swapped filling, wherever the piece now sits", () => {
    expect(lines([at(67)], [at(60)])).toEqual(["Neck M: 6D S → 6D+ S"]);
    expect(lines([at(67)], [{ ...at(60), section: "left" }])).toEqual(["Neck M: 6D S → 6D+ S"]);
    expect(lines([at()], [at(60)])).toEqual(["Neck M: filling not chosen → 6D+ S"]);
    expect(lines([at(67), { ...at(67), slot: 2 }], [at(60), { ...at(60), slot: 2 }])).toEqual(["Neck M ×2: 6D S → 6D+ S"]);
    expect(lines([at(60)], [at(60)])).toEqual([]);
  });

  it("still counts pieces put in and taken out", () => {
    expect(lines([loose], [])).toEqual(["6D S: 1 → 0"]);
    expect(lines([at(67)], [at(67), { ...at(60), slot: 2 }, loose])).toEqual(["6D S: 0 → 1", "Neck M · 6D+ S: 0 → 1"]);
  });
});
