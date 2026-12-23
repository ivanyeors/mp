// @vitest-environment jsdom
import { click, press, settle, typeField, until } from "@/components/block-editor/__tests__/dom";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";

type Row = Record<string, unknown>;
type Pending = { table: string; filters: Row; answer: (rows: Row[]) => void };

const db = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, pending: [] as Pending[] }));
const { sellCart, saveStockLines } = vi.hoisted(() => ({ sellCart: vi.fn(), saveStockLines: vi.fn() }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg/settings/inventory",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), message: vi.fn() }),
}));
vi.mock("@/components/settings/push-to-products-dialog", () => ({ PushToProductsDialog: () => null }));
vi.mock("@/components/ui/image-picker", () => ({ ImagePicker: () => null }));
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: ReactNode }) => (
    <select value={value} onChange={(e) => onValueChange(e.target.value)}>
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: ReactNode }) => <option value={value}>{children}</option>,
}));
vi.mock("../actions", () => ({
  saveStockLines,
  sellCart,
  listTemplates: vi.fn(async () => ({ templates: [] })),
  listFillingTemplates: vi.fn(async () => ({ templates: [] })),
  addInventoryItem: vi.fn(),
  deleteInventoryItem: vi.fn(),
  listInventoryItemUses: vi.fn(async () => ({ uses: [] })),
  renameInventoryItem: vi.fn(),
  setItemsPrimaryImage: vi.fn(),
  getItemImageUrls: vi.fn(async () => ({})),
  setComposedProductImage: vi.fn(),
  getComposedProductImageUrls: vi.fn(async () => ({})),
  getInventoryCostingState: vi.fn(async () => ({ prices: {}, families: [] })),
}));
vi.mock("@/lib/supabase/client", () => {
  const from = (table: string) => {
    const filters: Row = {};
    const builder = {
      select: () => builder,
      eq: (column: string, value: unknown) => {
        filters[column] = value;
        return builder;
      },
      then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => {
        const keyed = Object.keys(filters).some((k) => k !== "is_active");
        const answered = keyed
          ? new Promise((done) => db.pending.push({ table, filters, answer: (rows) => done({ data: rows, error: null }) }))
          : Promise.resolve({ data: structuredClone(db.tables[table] ?? []), error: null });
        return answered.then(resolve, reject);
      },
    };
    return builder;
  };
  const channel = { on: () => channel, subscribe: () => channel };
  return { supabaseClient: { from, channel: () => channel, removeChannel: () => undefined } };
});

const { default: InventoryPage } = await import("../page");
const { PageCanEditProvider } = await import("@/components/settings/page-can-edit");

const item = (id: number, category: string, name: string, size: string | null, subtype: string | null = null) => ({
  id,
  category,
  name,
  size,
  subtype,
  alteration_of_item_id: null,
  alteration_name: null,
});
const SILK = item(1, "cover", "Silk", "M");
const SATIN = item(2, "cover", "Satin", "S");
const HOLLOW = item(3, "filling", "Hollow", null, "6D (L)");
const VACUUM = item(4, "packaging", "Vacuum", "S");
const VELVET = item(5, "cover", "Velvet", "M");

const BOM: Record<string, Row[]> = {
  M: [{ item_id: 1, quantity: 1 }, { item_id: 3, quantity: 2 }, { item_id: 4, quantity: 1 }],
  S: [{ item_id: 2, quantity: 1 }, { item_id: 3, quantity: 5 }],
  short: [{ item_id: 3, quantity: 3 }],
  medium: [{ item_id: 3, quantity: 4 }],
  long: [{ item_id: 3, quantity: 8 }],
};
const PRODUCT_SIZE: Record<number, string> = { 10: "M", 11: "S" };

let root: Root | null = null;
beforeEach(async () => {
  sellCart.mockReset();
  saveStockLines.mockReset();
  db.pending = [];
  db.tables = {
    items: [SILK, SATIN, HOLLOW, VACUUM],
    inventory_balances: [1, 2, 3, 4, 5].map((id) => ({ item_id: id, on_hand: 50 })),
    pillow_products: [
      { id: 10, size: "M", kind: "basic" },
      { id: 11, size: "S", kind: "basic" },
    ],
    bom_lines: [],
    bolster_bom_lines: [],
  };
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <PageCanEditProvider canEdit>
        <InventoryPage />
      </PageCanEditProvider>,
    ),
  );
  await until(() => tile("Custom pillow"));
});
afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  await settle();
  document.body.innerHTML = "";
});

function tile(startsWith: string) {
  return [...document.querySelectorAll<HTMLElement>('[role="button"]')].find((el) => el.textContent?.startsWith(startsWith)) ?? null;
}
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const dialogTitled = (title: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].find((d) => d.querySelector("h2")?.textContent === title) ?? null;
function qtyInput(name: string) {
  const row = [...(dialog()?.querySelectorAll("tr") ?? [])].find((tr) => tr.querySelector("td")?.textContent?.includes(name));
  return row?.querySelector<HTMLInputElement>("input") ?? null;
}
const qtyOf = (name: string) => qtyInput(name)?.value ?? null;
const buttonIn = (root: ParentNode | null, text: string) =>
  [...(root?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find((b) => b.textContent?.trim() === text || b.getAttribute("aria-label") === text) ?? null;

async function choose(select: HTMLSelectElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

function linesFor(p: Pending) {
  if (p.table === "bom_lines") return BOM[PRODUCT_SIZE[Number(p.filters.product_id)]];
  return BOM[String(p.filters.variant)];
}
const key = (p: Pending) => (p.table === "bom_lines" ? PRODUCT_SIZE[Number(p.filters.product_id)] : String(p.filters.variant));
async function answerOne(which: string) {
  const at = db.pending.findIndex((p) => key(p) === which);
  expect(at, `no pending read for ${which}`).toBeGreaterThanOrEqual(0);
  const [p] = db.pending.splice(at, 1);
  await act(async () => p.answer(linesFor(p)));
  await settle();
}
async function answerAll() {
  while (db.pending.length) await answerOne(key(db.pending[0]));
}

async function realtimeReload(nextItems?: Row[]) {
  if (nextItems) db.tables.items = nextItems;
  act(() => void window.dispatchEvent(new Event("inventory:changed")));
  await settle(450);
}

async function openCustomPillow() {
  await click(tile("Custom pillow")!);
  await answerOne("M");
  await until(() => (qtyOf("Hollow") === "2" ? true : null));
}

describe("Inventory custom pillow drawer", () => {
  it("keeps an edited part quantity when another change reloads the page in the background", async () => {
    await openCustomPillow();
    typeField(qtyInput("Hollow")!, "7");
    expect(qtyOf("Hollow")).toBe("7");

    await realtimeReload();
    await answerAll();

    expect(qtyOf("Hollow")).toBe("7");
  });

  it("shows the size picked last when an older size's parts answer after it", async () => {
    await openCustomPillow();
    const size = dialog()!.querySelector("select")!;
    await choose(size, "S");
    await choose(size, "M");
    await answerOne("M");
    await answerOne("S");

    expect(size.value).toBe("M");
    expect(qtyOf("Silk")).toBe("1");
    expect(qtyOf("Hollow")).toBe("2");
  });

  it("loads the size's parts each time it opens", async () => {
    await openCustomPillow();
    typeField(qtyInput("Hollow")!, "7");
    press("Escape");
    await settle();
    expect(dialog()).toBeNull();

    await click(tile("Custom pillow")!);
    await answerOne("M");
    expect(qtyOf("Hollow")).toBe("2");
  });
});

describe("Inventory custom bolster drawer", () => {
  it("shows the length picked last when an older length's parts answer after it", async () => {
    await click(tile("Custom bolster")!);
    await answerOne("medium");
    expect(qtyOf("Hollow")).toBe("4");
    const variant = dialog()!.querySelector("select")!;
    await choose(variant, "short");
    await choose(variant, "long");
    await answerOne("long");
    await answerOne("short");

    expect(variant.value).toBe("long");
    expect(qtyOf("Hollow")).toBe("8");
  });
});

describe("Inventory custom drawers while the next parts load", () => {
  const qtyField = () => [...dialog()!.querySelectorAll<HTMLInputElement>("input")].find((i) => i.placeholder === "Qty")!;
  const stockOutCount = () => /Stock out \((\d+)\)/.exec(buttonIn(document.body, "Open stock out")!.textContent ?? "")?.[1];

  it("does not sell the previous size's parts while the picked size's parts load", async () => {
    await openCustomPillow();
    typeField(qtyField(), "1");
    await choose(dialog()!.querySelector("select")!, "S");

    await click(buttonIn(dialog(), "Sell")!);
    expect(sellCart).not.toHaveBeenCalled();
    expect(buttonIn(dialog(), "Sell")!.disabled).toBe(true);
    expect(qtyInput("Hollow")).toBeNull();

    await answerOne("S");
    await click(buttonIn(dialog(), "Sell")!);
    expect(sellCart.mock.calls.map(([arg]) => (arg as { parts: unknown }).parts)).toEqual([
      [{ itemId: 2, quantity: 1 }, { itemId: 3, quantity: 5 }],
    ]);
  });

  it("does not add the previous length's parts to the stock out while the picked length's parts load", async () => {
    await click(tile("Custom bolster")!);
    await answerOne("medium");
    typeField(qtyField(), "1");
    await choose(dialog()!.querySelector("select")!, "long");

    await click(buttonIn(dialog(), "Add another to stock out")!);
    expect(stockOutCount()).toBe("0");
    expect(buttonIn(dialog(), "Add another to stock out")!.disabled).toBe(true);

    await answerOne("long");
    await click(buttonIn(dialog(), "Add another to stock out")!);
    expect(stockOutCount()).toBe("8");
  });
});

describe("Inventory part drawer", () => {
  it("follows a reload of its group and closes when the group empties, without reopening when it returns", async () => {
    await click(tile("Covers")!);
    expect(dialogTitled("Covers")?.textContent).toContain("Silk");
    expect(dialogTitled("Covers")?.textContent).not.toContain("Velvet");

    await realtimeReload([SILK, SATIN, HOLLOW, VACUUM, VELVET]);
    expect(dialogTitled("Covers")?.textContent).toContain("Velvet");

    await realtimeReload([HOLLOW, VACUUM]);
    expect(dialogTitled("Covers")).toBeNull();

    await realtimeReload([SILK, SATIN, HOLLOW, VACUUM]);
    expect(dialogTitled("Covers")).toBeNull();
  });

  it("follows a reload in the All Parts drawer", async () => {
    await click(tile("All Parts")!);
    expect(dialogTitled("Custom parts")?.textContent).not.toContain("Velvet");
    await realtimeReload([SILK, SATIN, HOLLOW, VACUUM, VELVET]);
    expect(dialogTitled("Custom parts")?.textContent).toContain("Velvet");
  });
});

describe("Inventory filling conversion", () => {
  const BASE_6D = item(9, "filling", "6D", "S");
  const FOLD_6D = { ...item(8, "filling", "6D Fold", "S"), alteration_of_item_id: 9, alteration_name: "Fold" };
  const stockIn = (label: "6D" | "6D Fold") =>
    [...dialog()!.querySelectorAll<HTMLInputElement>('input[aria-label^="Stock in for "]')].find((input) => {
      const name = input.getAttribute("aria-label")!.replace("Stock in for ", "");
      return label === "6D Fold" ? name.startsWith("6D Fold") : name.startsWith("6D ") && !name.startsWith("6D Fold");
    })!;

  async function openFillingsWithBaseOnHand(onHand: number) {
    db.tables.inventory_balances = [
      ...db.tables.inventory_balances,
      { item_id: 9, on_hand: onHand },
      { item_id: 8, on_hand: 0 },
    ];
    await realtimeReload([SILK, SATIN, HOLLOW, VACUUM, FOLD_6D, BASE_6D]);
    await click(tile("Fillings")!);
  }

  it("counts the base stocked in by the same save and sends both lines together", async () => {
    await openFillingsWithBaseOnHand(1);

    typeField(stockIn("6D Fold"), "4");
    typeField(stockIn("6D"), "3");
    expect(dialog()!.textContent).toContain("Takes 4 out of 6D Fillings (S) (4 → 0), counting the 3 being stocked in.");
    const save = buttonIn(dialog(), "Save")!;
    expect(save.disabled).toBe(false);

    await click(save);
    await settle();
    expect(saveStockLines.mock.calls).toEqual([
      [{ stockIn: [{ itemId: 8, quantity: 4 }, { itemId: 9, quantity: 3 }], stockOut: [] }],
    ]);
  });

  it("shows the real count after the server refuses, and keeps what was typed", async () => {
    await openFillingsWithBaseOnHand(10);
    typeField(stockIn("6D"), "3");
    db.tables.inventory_balances = db.tables.inventory_balances.map((b) => (b.item_id === 9 ? { ...b, on_hand: 2 } : b));
    saveStockLines.mockRejectedValueOnce(new Error("Only 5 of the base filling on hand"));
    await click(buttonIn(dialog(), "Save")!);
    await settle();
    expect(toast.error).toHaveBeenCalledWith("Only 5 of the base filling on hand");
    expect(dialog()!.textContent).toContain("On hand: 2");
    expect(dialog()!.textContent).not.toContain("On hand: 10");
    expect(stockIn("6D").value).toBe("3");
  });

  it("refuses a save that converts more than the base and its stock in hold", async () => {
    await openFillingsWithBaseOnHand(1);

    typeField(stockIn("6D Fold"), "5");
    typeField(stockIn("6D"), "3");
    expect(dialog()!.querySelector('[role="alert"]')?.textContent).toBe(
      "Only 4 of 6D Fillings (S) on hand, counting the 3 being stocked in, so 5 can't be converted.",
    );
    expect(buttonIn(dialog(), "Save")!.disabled).toBe(true);
  });
});

describe("Inventory altered filling made when used", () => {
  const BASE_6D = item(67, "filling", "6D", "S");
  const FOLD_6D = { ...item(73, "filling", "6D Fold", "S"), alteration_of_item_id: 67, alteration_name: "Fold" };
  const HOME_6D = { ...item(110, "filling", "6D Home", "S"), alteration_of_item_id: 67, alteration_name: "Home" };
  const stockOut = (label: string) => dialog()!.querySelector<HTMLInputElement>(`input[aria-label="Stock out for ${label} Fillings (S)"]`)!;
  const card = (label: string) => stockOut(label).closest(".group.rounded.border")!.textContent;

  async function reloadWithBase(onHand: number) {
    db.tables.inventory_balances = [
      { item_id: 1, on_hand: 5 },
      { item_id: 67, on_hand: onHand },
      { item_id: 73, on_hand: 2 },
    ];
    db.tables.bom_lines = [{ product_id: 10, item_id: 1, quantity: 1 }, { product_id: 10, item_id: 110, quantity: 1 }];
    await realtimeReload([SILK, BASE_6D, FOLD_6D, HOME_6D]);
  }

  it("shows its own count beside what its base has, and none of that on the base", async () => {
    await reloadWithBase(5);
    await click(tile("Fillings")!);
    expect(card("6D Home")).toContain("On hand: 0Made from 6D Fillings (S) when used (5 on hand)");
    expect(card("6D Fold")).toContain("On hand: 2Made from 6D Fillings (S) when used (5 on hand)");
    expect(card("6D")).not.toContain("when used");
  });

  it("says what a Stock out takes from the base before saving, only past its own count", async () => {
    await reloadWithBase(5);
    await click(tile("Fillings")!);
    typeField(stockOut("6D Fold"), "2");
    expect(card("6D Fold")).not.toContain("Stock out takes");

    typeField(stockOut("6D Fold"), "3");
    typeField(stockOut("6D Home"), "2");
    expect(card("6D Fold")).toContain("Stock out takes 2 of its own and 1 from 6D Fillings (S), which will have 2 left.");
    expect(card("6D Home")).toContain("Stock out takes 2 from 6D Fillings (S), which will have 2 left.");
    expect(buttonIn(dialog(), "Save")!.disabled).toBe(false);
  });

  it("would mark Fillings low only when the base is out, if a parts list held an altered filling (Configure saves none)", async () => {
    await reloadWithBase(5);
    expect(tile("Fillings")!.textContent).not.toContain("Low stock");
    await reloadWithBase(0);
    expect(tile("Fillings")!.textContent).toContain("Low stock");
  });
});

describe("Inventory delete", () => {
  const PILLOW = { key: "pillow:6", kind: "pillow", label: "Premium XS pillow", removable: true };
  const TEMPLATE = { key: "template:15", kind: "warehouse_template", label: "Deep Blue S", removable: true };
  const PRODUCT = { key: "product:v1", kind: "product", label: "Silk Cover · M", removable: false };
  const inUse = () => dialogTitled(`${silkLabel()} is still in use`);
  let silkLabel = () => "";

  async function pressDeleteOnSilk(uses: object[]) {
    const actions = await import("../actions");
    vi.mocked(actions.listInventoryItemUses).mockResolvedValueOnce({ uses } as never);
    vi.mocked(actions.deleteInventoryItem).mockClear();
    await click(tile("Covers")!);
    const button = dialog()!.querySelector<HTMLButtonElement>('button[aria-label^="Delete Silk"]')!;
    silkLabel = () => button.getAttribute("aria-label")!.replace("Delete ", "");
    await click(button);
    await settle();
    return actions;
  }

  it("deletes an item nothing uses after the usual confirm, with no popup", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const { deleteInventoryItem } = await pressDeleteOnSilk([]);
    expect(confirm).toHaveBeenCalledOnce();
    expect(inUse()).toBeNull();
    expect(deleteInventoryItem).toHaveBeenCalledWith({ itemId: 1, removeFrom: undefined });
    confirm.mockRestore();
  });

  it("shows where an item is used and keeps it on Don't delete", async () => {
    const confirm = vi.spyOn(window, "confirm");
    const { deleteInventoryItem } = await pressDeleteOnSilk([PILLOW, TEMPLATE]);
    const popup = inUse()!;
    expect(popup.querySelector('[aria-label="Pillows"]')?.textContent).toBe("PillowsPremium XS pillow");
    expect(popup.querySelector('[aria-label="Warehouse templates"]')?.textContent).toBe("Warehouse templatesDeep Blue S");
    expect(confirm).not.toHaveBeenCalled();

    await click(buttonIn(popup, "Don't delete")!);
    await settle();
    expect(inUse()).toBeNull();
    expect(deleteInventoryItem).not.toHaveBeenCalled();
    confirm.mockRestore();
  });

  it("removes it from every use it showed, then deletes it", async () => {
    const { deleteInventoryItem } = await pressDeleteOnSilk([PILLOW, TEMPLATE]);
    vi.mocked(deleteInventoryItem).mockResolvedValueOnce({ ok: true, removedFrom: 2 } as never);
    await click(buttonIn(inUse(), "Remove from all 2 and delete")!);
    await settle();
    expect(deleteInventoryItem).toHaveBeenCalledWith({ itemId: 1, removeFrom: ["pillow:6", "template:15"] });
    expect(toast.success).toHaveBeenCalledWith("Removed from 2 places and deleted");
    expect(inUse()).toBeNull();
  });

  it("stays open with the new list when something started using it meanwhile", async () => {
    const { deleteInventoryItem } = await pressDeleteOnSilk([PILLOW]);
    const later = { key: "pillow:8", kind: "pillow", label: "Premium M pillow", removable: true };
    vi.mocked(deleteInventoryItem).mockResolvedValueOnce({ ok: false, uses: [PILLOW, later] } as never);
    await click(buttonIn(inUse(), "Remove and delete")!);
    await settle();
    expect(inUse()?.querySelector('[role="alert"]')?.textContent).toContain("Something else started using it");
    expect(inUse()?.textContent).toContain("Premium M pillow");
    expect(buttonIn(inUse(), "Remove from all 2 and delete")).not.toBeNull();
  });

  it("won't take it off a product: it asks for Products first", async () => {
    await pressDeleteOnSilk([PILLOW, PRODUCT]);
    expect(inUse()!.querySelector('[aria-label="Products"]')?.textContent).toBe("ProductsSilk Cover · M");
    expect(inUse()!.textContent).toContain("It's also in Products. Take it off that product there first");
    expect(buttonIn(inUse(), "Remove and delete")!.disabled).toBe(true);
  });
});

describe("Inventory stock out sale id", () => {
  async function addCustomPillowToStockOut() {
    await openCustomPillow();
    const qty = [...dialog()!.querySelectorAll<HTMLInputElement>("input")].find((i) => i.placeholder === "Qty")!;
    typeField(qty, "1");
    await click(buttonIn(dialog(), "Add another to stock out")!);
    press("Escape");
    await settle();
  }
  async function sell() {
    await click(buttonIn(dialogTitled("Stock out"), "Sell")!);
    await settle();
  }
  const saleIds = () => sellCart.mock.calls.map(([arg]) => (arg as { saleId: string }).saleId);

  it("retries a failed sale of the same stock out with the same id and gives a changed one a new id", async () => {
    sellCart.mockRejectedValueOnce(new Error("Network")).mockRejectedValueOnce(new Error("Network"));
    sellCart.mockResolvedValue({ alreadySold: false });
    await addCustomPillowToStockOut();
    await click(buttonIn(document.body, "Open stock out")!);

    await sell();
    await sell();
    expect(saleIds()).toHaveLength(2);
    expect(saleIds()[1]).toBe(saleIds()[0]);

    await click(buttonIn(dialogTitled("Stock out"), "Undo")!);
    await sell();
    expect(saleIds()).toHaveLength(3);
    expect(saleIds()[2]).not.toBe(saleIds()[0]);
    await until(() => (dialogTitled("Stock out") ? null : true));

    await addCustomPillowToStockOut();
    await click(buttonIn(document.body, "Open stock out")!);
    await sell();
    expect(saleIds()).toHaveLength(4);
    expect(new Set(saleIds()).size).toBe(3);
  });
});

describe("Inventory add drawer", () => {
  it("starts each opening with one blank entry and no error", async () => {
    await click(buttonIn(document.body, "Add inventory item")!);
    await click(buttonIn(dialog(), "Add more")!);
    typeField(document.querySelector<HTMLInputElement>("#add-item-name-0")!, "");
    await act(async () => void dialog()!.querySelector("form")!.requestSubmit());
    expect(dialog()!.textContent).toContain("Item 1: Name is required");
    expect(document.querySelector("#add-item-name-1")).not.toBeNull();

    press("Escape");
    await settle();
    expect(dialog()).toBeNull();

    await click(buttonIn(document.body, "Add inventory item")!);
    expect(document.querySelector<HTMLInputElement>("#add-item-name-0")!.value).toBe("");
    expect(document.querySelector("#add-item-name-1")).toBeNull();
    expect(dialog()!.textContent).not.toContain("Name is required");
  });

  it("asks for no subtype, which nothing would show, and previews what a new name becomes", async () => {
    await click(buttonIn(document.body, "Add inventory item")!);
    expect(document.querySelector("#add-item-subtype-0")).toBeNull();
    expect(dialog()!.textContent).not.toContain("Subtype");

    typeField(document.querySelector<HTMLInputElement>("#add-item-name-0")!, "Green Full");
    expect(dialog()!.textContent).toContain("Shows as Green Full Cover, size M");
    expect(dialog()!.textContent).toContain("A new product.");
  });

  it("offers the category's names and says when a name adds a size to one", async () => {
    await click(buttonIn(document.body, "Add inventory item")!);
    const options = [...document.querySelectorAll<HTMLOptionElement>("#add-item-names-0 option")].map((o) => o.value);
    expect(options).toEqual(["Satin", "Silk"]);

    typeField(document.querySelector<HTMLInputElement>("#add-item-name-0")!, "Satin");
    expect(dialog()!.textContent).toContain("Adds a size to Satin Cover, which has S.");
  });

  it("refuses a size the name already has, before anything is sent", async () => {
    const { addInventoryItem } = await import("../actions");
    await click(buttonIn(document.body, "Add inventory item")!);
    typeField(document.querySelector<HTMLInputElement>("#add-item-name-0")!, "Silk");
    expect(dialog()!.textContent).toContain("Silk Cover already has size M. Stock in on it instead.");

    await act(async () => void dialog()!.querySelector("form")!.requestSubmit());
    expect(dialog()!.textContent).toContain("Item 1: Silk Cover already has size M. Stock in on it instead.");
    expect(addInventoryItem).not.toHaveBeenCalled();
  });

  it("warns when a name differs from an existing one only by its capitals", async () => {
    await click(buttonIn(document.body, "Add inventory item")!);
    typeField(document.querySelector<HTMLInputElement>("#add-item-name-0")!, "silk");
    expect(dialog()!.textContent).toContain('"Silk" already exists. Type it the same way to add a size to it');
  });
});

describe("Inventory item label", () => {
  it("shows a stored subtype on the item while its family keeps the name alone", async () => {
    await realtimeReload([SILK, SATIN, HOLLOW, VACUUM, item(6, "cover", "Green", "M", "Full Cover")]);
    await click(tile("Covers")!);
    const covers = dialogTitled("Covers")!;
    expect(covers.textContent).toContain("Green (Full Cover)");
    expect(buttonIn(covers, "Toggle Green")).not.toBeNull();
    expect(buttonIn(covers, "Toggle Green (Full Cover)")).toBeNull();
  });
});

describe("Inventory stock out naming", () => {
  const saysCart = () => {
    const toasts = [toast, toast.success, toast.error, toast.message].flatMap((fn) => vi.mocked(fn).mock.calls.map(([text]) => String(text)));
    const labels = [...document.querySelectorAll("[aria-label]")].map((el) => el.getAttribute("aria-label") ?? "");
    return [document.body.textContent ?? "", ...labels, ...toasts].filter((text) => /cart/i.test(text));
  };

  it("calls the in-store sale Stock out on the page, in each drawer that adds to it and in its messages", async () => {
    expect(buttonIn(document.body, "Open stock out")?.textContent).toBe("Stock out (0)");
    expect(saysCart()).toEqual([]);

    db.tables.bom_lines = BOM.M.map((line) => ({ product_id: 10, ...line }));
    await realtimeReload();
    await click(tile("M")!);
    expect(buttonIn(dialog(), "Add to stock out")).not.toBeNull();
    expect(saysCart()).toEqual([]);
    press("Escape");
    await settle();

    await openCustomPillow();
    typeField([...dialog()!.querySelectorAll<HTMLInputElement>("input")].find((i) => i.placeholder === "Qty")!, "1");
    await click(buttonIn(dialog(), "Add another to stock out")!);
    press("Escape");
    await settle();

    await click(buttonIn(document.body, "Open stock out")!);
    expect(dialogTitled("Stock out")?.textContent).toContain("Hollow");
    expect(saysCart()).toEqual([]);
  });
});

describe("Stock out of a recipe holding a Neck support", () => {
  const FILL_S = item(60, "filling", "6D+", "S");
  const FILL_L = item(57, "filling", "6D+", "L");
  const NECK = item(62, "accessories", "Cervical Neck Support", "M");

  it("asks which filling it is made of, offers the recipe's, and sends the answer", async () => {
    const actions = await import("../actions");
    vi.mocked(actions.listTemplates).mockResolvedValue({ templates: [{ id: 15, name: "Linen M" }] } as never);
    vi.mocked(actions.listFillingTemplates).mockResolvedValue({ templates: [{ id: 7, name: "Side sleeper" }] } as never);
    const packs: Record<string, Row> = {
      15: { template: { name: "Linen M" }, lines: [{ item_id: 4, quantity: 1 }, { item_id: 62, quantity: 1 }] },
      7: {
        template: { name: "Side sleeper" },
        lines: [],
        packList: [{ item_id: 60, count: 3 }, { item_id: 62, made_of_item_id: 60, count: 1 }],
      },
    };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json(packs[url.split("/").at(-1)!])));
    sellCart.mockResolvedValue({ ok: true, alreadySold: false });
    db.tables.bom_lines = [{ product_id: 10, item_id: 4, quantity: 1 }];
    db.tables.inventory_balances = [
      { item_id: 4, on_hand: 50 },
      { item_id: 60, on_hand: 7 },
      { item_id: 57, on_hand: 1 },
      { item_id: 62, on_hand: 0 },
    ];
    await realtimeReload([VACUUM, FILL_S, FILL_L, NECK]);

    await click(await until(() => tile("M50")));
    const drawer = await until(() => dialogTitled("Sell pillow (M)"));
    const [recipe, mix] = [...drawer.querySelectorAll("select")];
    await choose(recipe, "15");
    await choose(mix, "7");
    const question = await until(() => drawer.querySelector<HTMLElement>('[role="group"]'));
    expect(question.textContent).toContain("Neck support M: which filling is it made of? (required)");
    expect(question.textContent).toContain("6D+ S suggested by the recipe");
    expect(question.querySelector("select")!.value).toBe("");

    await click(buttonIn(drawer, "Add to stock out")!);
    expect(toast.error).toHaveBeenCalledWith("Choose which filling the Cervical Neck Support is made of.");

    await choose(question.querySelector("select")!, "57");
    expect(drawer.textContent).toContain("Available: 1");
    await choose(question.querySelector("select")!, "");
    await click(buttonIn(question, "Use 6D+ S")!);
    expect(drawer.textContent).toContain("Available: 1");
    await click(buttonIn(drawer, "Add to stock out")!);

    await click(buttonIn(document.body, "Open stock out")!);
    const cart = await until(() => dialogTitled("Stock out"));
    expect(cart.textContent).toContain("Neck support M made of 6D+ S");
    await click(buttonIn(cart, "Sell")!);
    expect(sellCart.mock.calls[0][0].builds).toEqual([
      { templateId: 15, fillingTemplateId: 7, quantity: 1, neckFillings: [{ itemId: 62, madeOfItemId: 60 }] },
    ]);
    vi.unstubAllGlobals();
  });
});

describe("Inventory of a Neck support", () => {
  const NECKS = (["XS", "S", "M", "L"] as const).map((size, i) => item([66, 61, 62, 63][i], "accessories", "Cervical Neck Support", size));
  const EAR_PAD = item(41, "accessories", "Ear Comfort Pad", null);
  const family = (name: string, ids: number[]) => ({
    key: `accessories\u0000${name}`,
    category: "accessories",
    name,
    title: name,
    sizes: ids.map((itemId) => ({ itemId, size: null, costCents: 300, msrpCents: 3900, productId: null })),
    push: "new",
    productId: null,
    productSlug: null,
    productStatus: null,
  });
  const familyBox = (drawer: HTMLElement, name: string) => buttonIn(drawer, `Toggle ${name}`)!.closest<HTMLElement>(".rounded.border")!;
  const labels = (box: HTMLElement) =>
    [...box.querySelectorAll("button,input")].map((el) => (el.getAttribute("aria-label") ?? el.textContent ?? "").trim());

  async function openAccessories(which = "Accessories", title = "Accessories") {
    const actions = await import("../actions");
    vi.mocked(actions.getInventoryCostingState).mockResolvedValue({
      canSeeCost: true,
      canSetCost: true,
      canPushToProducts: true,
      prices: Object.fromEntries([41, 61, 62, 63, 66].map((id) => [id, { costCents: 300, msrpCents: 3900 }])),
      families: [family("Cervical Neck Support", [66, 61, 62, 63]), family("Ear Comfort Pad", [41])],
    } as never);
    db.tables.inventory_balances = [
      { item_id: 41, on_hand: 12 },
      ...[10, 1, 92, 96].map((on_hand, i) => ({ item_id: NECKS[i].id, on_hand })),
    ];
    await realtimeReload([...NECKS, EAR_PAD]);
    await click(tile(which)!);
    return until(() => dialogTitled(title));
  }

  it.each([
    ["Accessories", "Accessories"],
    ["All Parts", "Custom parts"],
  ])("in %s, shows words in place of the four counts and offers no stock move or Push", async (which, title) => {
    const box = familyBox(await openAccessories(which, title), "Cervical Neck Support");
    expect(box.textContent!.match(/Made from fillings, not counted/g)).toHaveLength(4);
    expect(box.textContent).toContain("4 items, not in Products");
    expect(box.textContent).not.toMatch(/on hand/i);
    expect(labels(box).filter((l) => /^(Stock in|Stock out|Push|Add$)/.test(l))).toEqual([]);
    expect(labels(box).filter((l) => l === "Rename")).toHaveLength(4);
    expect(box.textContent).toContain("Cost $3.00");
  });

  it("keeps all of them on an Ear Comfort Pad", async () => {
    const box = familyBox(await openAccessories(), "Ear Comfort Pad");
    expect(box.textContent).toContain("1 item, 12 on hand");
    expect(box.textContent).toContain("On hand: 12");
    expect(box.textContent).not.toContain("not counted");
    const offered = labels(box);
    for (const start of ["Stock in for ", "Stock out for ", "Push Ear Comfort Pad", "Add", "Rename"]) {
      expect(offered.some((l) => l.startsWith(start)), start).toBe(true);
    }
  });

  it("leaves the four counts out of the Accessories total", async () => {
    await openAccessories();
    expect(tile("Accessories")!.textContent).toContain("On hand: 12");
  });

  it("does not let one limit a pillow or mark its category low", async () => {
    db.tables.bom_lines = [
      { product_id: 10, item_id: 4, quantity: 1 },
      { product_id: 10, item_id: 62, quantity: 1 },
    ];
    db.tables.inventory_balances = [{ item_id: 4, on_hand: 50 }];
    await realtimeReload([VACUUM, ...NECKS]);
    expect(tile("M50")).not.toBeNull();
    expect(tile("Accessories")!.textContent).not.toContain("Low stock");
    expect(tile("Accessories")!.textContent).toContain("Made from fillings, not counted");
  });

  it("is left out of a Custom pillow whose parts list holds one", async () => {
    await realtimeReload([SILK, HOLLOW, VACUUM, ...NECKS]);
    await click(tile("Custom pillow")!);
    const [read] = db.pending.splice(0);
    await act(async () => read.answer([...BOM.M, { item_id: 62, quantity: 1 }]));
    await settle();
    expect(dialog()!.textContent).not.toContain("Cervical");
    typeField([...dialog()!.querySelectorAll<HTMLInputElement>("input")].find((i) => i.placeholder === "Qty")!, "1");
    await click(buttonIn(dialog(), "Sell")!);
    expect(sellCart.mock.calls[0][0].parts).toEqual([
      { itemId: 1, quantity: 1 },
      { itemId: 3, quantity: 2 },
      { itemId: 4, quantity: 1 },
    ]);
  });

  it("offers no initial stock when one is added", async () => {
    await click(buttonIn(document.body, "Add inventory item")!);
    await choose(dialog()!.querySelector("select")!, "accessories");
    typeField(document.querySelector<HTMLInputElement>("#add-item-initial-stock-0")!, "5");
    typeField(document.querySelector<HTMLInputElement>("#add-item-name-0")!, "Cervical Neck Support");
    expect(document.querySelector("#add-item-initial-stock-0")).toBeNull();
    expect(dialog()!.textContent).toContain("Made from fillings, not counted");

    const { addInventoryItem } = await import("../actions");
    vi.mocked(addInventoryItem).mockResolvedValue({ ok: true, item: { id: 99 } } as never);
    await act(async () => void dialog()!.querySelector("form")!.requestSubmit());
    expect(vi.mocked(addInventoryItem).mock.lastCall![0]).toMatchObject({ name: "Cervical Neck Support", initialStock: 0 });
  });
});
