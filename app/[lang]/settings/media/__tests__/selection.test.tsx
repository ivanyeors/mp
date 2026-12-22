// @vitest-environment jsdom
import { unzipSync, strFromU8 } from "fflate";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { until } from "@/components/block-editor/__tests__/dom";
import {
  badge,
  buttonByText,
  byLabel,
  card,
  cardButton,
  cards,
  json,
  menuItem,
  mount,
  press,
  type,
  unmount,
} from "./harness";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/settings/media",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const { toast } = await import("sonner");
const { default: MediaPage } = await import("@/app/[lang]/settings/media/media-page");
const { MAX_ZIP_FILES, MEDIA_CSV_HEADER } = await import("@/lib/media-assets/export");
const { BULK_MAX_IDS } = await import("@/lib/media-assets/types");

const CAMPAIGN = { id: "f-campaign", name: "Campaign" };
const PRODUCTS = { id: "f-products", name: "Products" };

type Row = {
  id: string;
  kind: string;
  name: string;
  hosted_url: string | null;
  drive_url?: string | null;
  mime_type?: string | null;
  folder_id: string | null;
  tags: string[];
  created_at: string;
};

const ASSETS: Row[] = [
  { id: "a1", kind: "image", name: "Hero banner", hosted_url: "https://cdn.test/a1.webp", mime_type: "image/webp", folder_id: CAMPAIGN.id, tags: ["launch"], created_at: "2026-11-04T00:00:00Z" },
  { id: "a2", kind: "image", name: "Side sleep", hosted_url: "https://cdn.test/a2.webp", mime_type: "image/webp", folder_id: CAMPAIGN.id, tags: [], created_at: "2026-11-03T00:00:00Z" },
  { id: "a3", kind: "pdf", name: "Care guide", hosted_url: null, drive_url: "https://drive.google.com/file/d/p1/view", mime_type: "application/pdf", folder_id: null, tags: ["care"], created_at: "2026-11-02T00:00:00Z" },
  { id: "a4", kind: "image", name: "Pillow top", hosted_url: "https://cdn.test/a4.webp", mime_type: "image/webp", folder_id: null, tags: [], created_at: "2026-11-01T00:00:00Z" },
];
const IN_USE = { a1: [{ type: "product_image", label: "Product", ref_id: "p" }] };
const many = (n: number): Row[] =>
  Array.from({ length: n }, (_, i) => ({
    ...ASSETS[1],
    id: `b${i}`,
    name: `Shot ${i}`,
    created_at: new Date(Date.UTC(2026, 9, 1) + i * 60_000).toISOString(),
  }));
const usageOk = () => json({ ok: true, usages: {}, byAssetId: IN_USE });

let rows: Row[];
let serverInUse: Set<string>;
let serverGone: Set<string>;
let serverOrphans: Set<string>;
let bulkStatus: number;
let bulkCount: number;
let failBulkCall: number | null;
let usageAnswer: () => Promise<Response>;
let fetchMock: MockInstance<typeof fetch>;
let saved: Array<{ name: string; blob: Blob }>;

const seeded = () => ({
  assets: { ok: true as const, assets: rows },
  folders: { ok: true as const, folders: [CAMPAIGN, PRODUCTS] },
});

const bulkCalls = () =>
  fetchMock.mock.calls
    .filter(([u, i]) => String(u) === "/api/media-assets/bulk" && i?.method === "POST")
    .map(([, i]) => JSON.parse(String(i!.body)));

function answerBulk(body: { action: string; ids: string[]; folderId?: string | null; tags?: string[] }) {
  bulkCount += 1;
  if (body.ids.length > BULK_MAX_IDS) return json({ error: `ids must list 1 to ${BULK_MAX_IDS} assets` }, 400);
  if (bulkStatus !== 200) return json({ error: "Database went away" }, bulkStatus);
  if (bulkCount === failBulkCall) return json({ error: "Database went away" }, 500);
  const asked = new Set(body.ids);
  const missing = body.ids.filter((id) => serverGone.has(id));
  const chosen = rows.filter((r) => asked.has(r.id) && !serverGone.has(r.id));
  if (body.action === "delete") {
    const skipped = chosen.filter((r) => serverInUse.has(r.id));
    const deleted = chosen.filter((r) => !serverInUse.has(r.id)).map((r) => r.id);
    const gone = new Set([...deleted, ...missing]);
    rows = rows.filter((r) => !gone.has(r.id));
    return json({
      ok: true,
      deleted,
      skipped: skipped.map((r) => ({ id: r.id, name: r.name, usages: [], deletable: true })),
      missing,
      orphanedFiles: deleted.filter((id) => serverOrphans.has(id)).map((id) => `library/${id}.webp`),
    });
  }
  const updated = chosen.map((r) => {
    if (body.action === "move") return { ...r, folder_id: body.folderId ?? null };
    const tags = body.action === "add_tags" ? [...new Set([...r.tags, ...body.tags!])] : r.tags.filter((t) => !body.tags!.includes(t));
    return { ...r, tags };
  });
  const byId = new Map(updated.map((u) => [u.id, u]));
  rows = rows.map((r) => byId.get(r.id) ?? r);
  return json({ ok: true, assets: updated, missing });
}

beforeEach(() => {
  rows = ASSETS.map((r) => ({ ...r, tags: [...r.tags] }));
  serverInUse = new Set(["a1"]);
  serverGone = new Set();
  serverOrphans = new Set();
  bulkStatus = 200;
  bulkCount = 0;
  failBulkCall = null;
  usageAnswer = usageOk;
  saved = [];
  vi.clearAllMocks();
  window.localStorage.clear();
  fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url === "/api/media/usage") return usageAnswer();
    if (url === "/api/media-assets/bulk" && method === "POST") return answerBulk(JSON.parse(String(init!.body)));
    if (url === "/api/media-assets" && method === "GET") return json({ ok: true, assets: rows });
    if (url.startsWith("https://cdn.test/")) {
      const n = Number(url.match(/a(\d+)\.webp$/)![1]);
      return Promise.resolve(new Response(new Uint8Array([n, n, n]), { status: 200 }));
    }
    if (url.match(/\/usage$/)) return json({ ok: true, usages: [] });
    return json({ ok: true });
  });
  URL.createObjectURL = vi.fn(() => `blob:test/${saved.length}`);
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    const blob = vi.mocked(URL.createObjectURL).mock.lastCall![0] as Blob;
    saved.push({ name: this.download, blob });
  });
});

afterEach(async () => {
  await unmount();
  vi.restoreAllMocks();
});

const usageLoaded = () => until(() => (badge("Hero banner") === "1 use" ? true : null));
const checkbox = (name: string) => byLabel<HTMLButtonElement>(`Select ${name}`)!;
const clickWith = (el: Element, init: MouseEventInit = {}) =>
  act(() => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
  });
function key(el: Element, k: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init });
  act(() => {
    el.dispatchEvent(event);
  });
  return event;
}
const nameOf = (li: Element) => li.querySelector('[data-slot="asset-name"]')!.textContent;
const selectedNames = () =>
  cards().filter((li) => li.querySelector('[role="checkbox"]')!.getAttribute("aria-checked") === "true").map(nameOf);
const reloaded = () => fetchMock.mock.calls.some(([u, i]) => String(u) === "/api/media-assets" && !i?.method);
const usesColumn = MEDIA_CSV_HEADER.indexOf("uses");
function holdUsage() {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  usageAnswer = () => gate.then(usageOk);
  return async () => {
    await act(async () => {
      release();
      await gate;
    });
  };
}
const exportButton = () => byLabel<HTMLButtonElement>("Export list");
const settledUsage = () => until(() => (exportButton()?.disabled === false ? true : null));
const announced = () => document.querySelector('p[role="status"].sr-only')!.textContent;
const bar = () => document.querySelector<HTMLElement>('section[aria-label="Selected files"]');
const dialog = () => until(() => document.querySelector<HTMLElement>('[role="dialog"]'));
const search = () => document.querySelector<HTMLInputElement>('input[aria-label="Search media"]')!;
const readBlob = (blob: Blob) =>
  new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
const toastText = (fn: (...args: never[]) => unknown) =>
  vi.mocked(fn).mock.calls.map((args) => JSON.stringify(args)).join("\n");
const csvRows = async (i: number) =>
  strFromU8(await readBlob(saved[i].blob)).trim().split(/\r?\n/).map((line) => line.split(","));

describe("selecting files", () => {
  it("lists the files with a checkbox named after each, marks selected ones and announces the count", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    const grid = document.querySelector('ul[aria-label="Media files"]')!;
    expect(grid.hasAttribute("role")).toBe(false);
    expect(grid.hasAttribute("aria-multiselectable")).toBe(false);
    expect(grid.querySelector('[role="row"], [role="gridcell"], [aria-selected]')).toBeNull();
    expect(cards().map((li) => li.querySelector('[role="checkbox"]')!.getAttribute("aria-label"))).toEqual([
      "Select Hero banner",
      "Select Side sleep",
      "Select Care guide",
      "Select Pillow top",
    ]);
    expect(cards().map((li) => li.querySelector('[role="checkbox"]')!.getAttribute("aria-checked"))).toEqual([
      "false",
      "false",
      "false",
      "false",
    ]);
    expect(announced()).toBe("");
    expect(bar()).toBeNull();

    clickWith(checkbox("Hero banner"));
    clickWith(checkbox("Care guide"));
    expect(selectedNames()).toEqual(["Hero banner", "Care guide"]);
    expect(checkbox("Hero banner").getAttribute("aria-checked")).toBe("true");
    expect(announced()).toBe("2 selected");
    expect(bar()!.textContent).toContain("2 selected");
    expect(grid.hasAttribute("data-selecting")).toBe(true);
  });

  it("opens details on a card click until something is selected, then a click toggles", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    clickWith(checkbox("Hero banner"));
    clickWith(cardButton("Side sleep")!);
    expect(selectedNames()).toEqual(["Hero banner", "Side sleep"]);
    clickWith(cardButton("Hero banner")!);
    expect(selectedNames()).toEqual(["Side sleep"]);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("selects a range with Shift-click over the order on screen, backwards too", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    clickWith(checkbox("Pillow top"));
    clickWith(checkbox("Side sleep"), { shiftKey: true });
    expect(selectedNames()).toEqual(["Side sleep", "Care guide", "Pillow top"]);
    expect(announced()).toBe("3 selected");
  });

  it("keeps the selected files a filter still shows and drops the others for good", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    clickWith(checkbox("Hero banner"));
    clickWith(checkbox("Side sleep"));
    type(search(), "side");
    expect(announced()).toBe("1 selected");
    type(search(), "");
    expect(cards()).toHaveLength(4);
    expect(selectedNames()).toEqual(["Side sleep"]);
  });

  it("offers Select all N matching in the bar", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    clickWith(checkbox("Care guide"));
    act(() => buttonByText("Select all 4 matching", bar()!)!.click());
    expect(selectedNames()).toHaveLength(4);
    expect(buttonByText("Select all 4 matching", bar()!)).toBeNull();
  });

  it("selects and clears every visible file from the list header", async () => {
    window.localStorage.setItem("media-library:view", "list");
    await mount(<MediaPage initialData={seeded()} canEdit />);
    const header = byLabel<HTMLButtonElement>("Select all 4 files")!;
    clickWith(header);
    expect(document.querySelectorAll("tbody tr[data-selected]")).toHaveLength(4);
    expect(header.getAttribute("aria-checked")).toBe("true");
    clickWith(header);
    expect(document.querySelectorAll("tbody tr[data-selected]")).toHaveLength(0);
    clickWith(checkbox("Side sleep"));
    expect(header.getAttribute("aria-checked")).toBe("mixed");
  });
});

describe("keyboard", () => {
  it("toggles a focused card with Space instead of opening it", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    const hero = cardButton("Hero banner")!;
    hero.focus();
    expect(key(hero, " ").defaultPrevented).toBe(true);
    expect(selectedNames()).toEqual(["Hero banner"]);
    key(hero, " ");
    expect(selectedNames()).toEqual([]);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("clears the selection with Escape", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    clickWith(checkbox("Hero banner"));
    clickWith(checkbox("Side sleep"));
    key(cardButton("Side sleep")!, "Escape");
    expect(selectedNames()).toEqual([]);
    expect(bar()).toBeNull();
  });

  it("selects every file matching the filters with Ctrl+A or ⌘A, but not inside the search box", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    const inSearch = key(search(), "a", { ctrlKey: true });
    expect(inSearch.defaultPrevented).toBe(false);
    expect(selectedNames()).toEqual([]);

    expect(key(cardButton("Care guide")!, "a", { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(selectedNames()).toHaveLength(4);
    key(cardButton("Care guide")!, "Escape");

    act(() => document.querySelectorAll<HTMLButtonElement>('nav[aria-label="Folders"] li > button')[2].click());
    key(cardButton("Hero banner")!, "A", { metaKey: true });
    expect(selectedNames()).toEqual(["Hero banner", "Side sleep"]);
    expect(announced()).toBe("2 selected");
  });

  it("leaves Escape to the search box and to an open menu, keeping the selection", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    clickWith(checkbox("Hero banner"));
    key(search(), "Escape");
    expect(selectedNames()).toEqual(["Hero banner"]);

    press(buttonByText("Move to", bar()!)!, "Enter");
    const item = await until(() => menuItem("Products"));
    key(item, "Escape");
    await until(() => (document.querySelector('[role="menu"]') ? null : true));
    expect(selectedNames()).toEqual(["Hero banner"]);
  });
});

describe("selection bar actions", () => {
  it("moves two files to a folder in one request and shows the new folder in the list", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    clickWith(checkbox("Hero banner"));
    clickWith(checkbox("Care guide"));
    press(buttonByText("Move to", bar()!)!, "Enter");
    act(() => menuItem("Products")!.click());
    await until(() => (bar() ? null : true));

    expect(bulkCalls()).toEqual([{ action: "move", ids: ["a1", "a3"], folderId: PRODUCTS.id }]);
    expect(toastText(toast.success)).toContain("Moved 2 files to Products");

    act(() => byLabel("List view")!.click());
    const folderOf = (name: string) =>
      [...document.querySelectorAll("tbody tr")].find((tr) => tr.querySelector("td:nth-child(2)")?.textContent === name)!
        .querySelector("td:nth-child(6)")!.textContent;
    expect(folderOf("Hero banner")).toBe("Products");
    expect(folderOf("Care guide")).toBe("Products");
    expect(folderOf("Side sleep")).toBe("Campaign");
  });

  it("deletes only the unused files after a confirm that lists the one in use", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await usageLoaded();
    for (const name of ["Hero banner", "Side sleep", "Care guide"]) clickWith(checkbox(name));
    act(() => buttonByText("Delete", bar()!)!.click());
    const confirm = await dialog();

    expect(confirm.textContent).toContain("Delete 2 files permanently?");
    expect(confirm.textContent).toContain("2 unused will be deleted. 1 is in use and will be kept:");
    expect(confirm.querySelector('ul[aria-label="Files in use"]')!.textContent).toContain("Hero banner");
    expect(confirm.textContent).toContain("can't be undone");
    expect(buttonByText("Delete 3", confirm)).toBeNull();
    expect(bulkCalls()).toEqual([]);

    act(() => buttonByText("Delete 2", confirm)!.click());
    await until(() => (cards().length === 2 ? true : null));

    expect(bulkCalls()).toEqual([{ action: "delete", ids: ["a2", "a3"] }]);
    expect(cards().map(nameOf)).toEqual(["Hero banner", "Pillow top"]);
    expect(vi.mocked(toast.success)).toHaveBeenCalledWith("Deleted 2 files", { description: "Kept 1 in use: Hero banner" });
    expect(bar()).toBeNull();
  });

  it("reports a file the server found in use and keeps it on screen", async () => {
    serverInUse = new Set(["a1", "a4"]);
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await usageLoaded();
    clickWith(checkbox("Side sleep"));
    clickWith(checkbox("Pillow top"));
    act(() => buttonByText("Delete", bar()!)!.click());
    const confirm = await dialog();
    expect(confirm.textContent).toContain("Delete 2 files permanently?");
    act(() => buttonByText("Delete 2", confirm)!.click());
    await until(() => (cards().length === 3 ? true : null));

    expect(cards().map(nameOf)).toEqual(["Hero banner", "Care guide", "Pillow top"]);
    expect(vi.mocked(toast.success)).toHaveBeenCalledWith("Deleted 1 file", { description: "Kept 1 in use: Pillow top" });
  });

  it("reloads the library when a bulk request fails", async () => {
    bulkStatus = 500;
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await usageLoaded();
    clickWith(checkbox("Side sleep"));
    act(() => buttonByText("Delete", bar()!)!.click());
    act(() => buttonByText("Delete 1", document.querySelector('[role="dialog"]')!)!.click());
    await until(() => (vi.mocked(toast.error).mock.calls.length ? true : null));
    expect(toastText(toast.error)).toContain("Database went away");
    await until(() => (reloaded() ? true : null));
    expect(cards()).toHaveLength(4);
  });

  it("copies one URL per line, the Drive URL for a file without a hosted one", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await mount(<MediaPage initialData={seeded()} canEdit />);
    key(cardButton("Hero banner")!, "a", { ctrlKey: true });
    act(() => buttonByText("Copy URLs", bar()!)!.click());
    await until(() => (writeText.mock.calls.length ? true : null));

    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toBe(
      [
        "https://cdn.test/a1.webp",
        "https://cdn.test/a2.webp",
        "https://drive.google.com/file/d/p1/view",
        "https://cdn.test/a4.webp",
      ].join("\n"),
    );
    await until(() => (vi.mocked(toast.success).mock.calls.length ? true : null));
    expect(vi.mocked(toast.success).mock.calls[0][0]).toBe("Copied 4 URLs");
  });

  it("downloads a zip of the selected images only and names the Drive file it left out", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    for (const name of ["Hero banner", "Care guide", "Pillow top"]) clickWith(checkbox(name));
    act(() => buttonByText("Download", bar()!)!.click());
    await until(() => (saved.length ? true : null));

    expect(saved).toHaveLength(1);
    expect(saved[0].name).toMatch(/^mpillow-media-\d{4}-\d{2}-\d{2}\.zip$/);
    const zip = unzipSync(await readBlob(saved[0].blob));
    expect(Object.keys(zip).sort()).toEqual(["Hero banner.webp", "Pillow top.webp"]);
    expect([...zip["Pillow top.webp"]]).toEqual([4, 4, 4]);
    const fetched = fetchMock.mock.calls.map(([u]) => String(u)).filter((u) => u.startsWith("http"));
    expect(fetched.sort()).toEqual(["https://cdn.test/a1.webp", "https://cdn.test/a4.webp"]);
    const [message, options] = vi.mocked(toast.success).mock.lastCall as [string, { description: string }];
    expect(message).toBe("Downloaded 2 files as a zip");
    expect(options.description).toContain("Care guide (Drive link");
    expect(bar()!.textContent).toContain("3 selected");
  });

  it("disables Download past the zip cap and names the cap", async () => {
    rows = many(MAX_ZIP_FILES + 1);
    await mount(<MediaPage initialData={seeded()} canEdit />);
    key(cardButton("Shot 7")!, "a", { ctrlKey: true });
    expect(bar()!.textContent).toContain(`${MAX_ZIP_FILES + 1} selected`);
    const download = buttonByText("Download", bar()!)!;
    expect(download.disabled).toBe(true);
    act(() => download.parentElement!.focus());
    const tip = await until(() => document.querySelector('[role="tooltip"]'));
    expect(tip.textContent).toBe(`A zip holds at most ${MAX_ZIP_FILES} files. Select ${MAX_ZIP_FILES} or fewer to download.`);
  });

  it("exports the selection as a CSV, and every matching file from the toolbar when nothing is selected", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    type(search(), "side");
    await settledUsage();
    act(() => byLabel("Export list")!.click());
    const csvLines = async (i: number) => strFromU8(await readBlob(saved[i].blob)).trim().split(/\r?\n/);
    expect(saved[0].name).toMatch(/^mpillow-media-\d{4}-\d{2}-\d{2}\.csv$/);
    const toolbarCsv = await csvLines(0);
    expect(toolbarCsv).toHaveLength(2);
    expect(toolbarCsv[1]).toMatch(/^Side sleep,image,/);

    type(search(), "");
    clickWith(checkbox("Care guide"));
    clickWith(checkbox("Hero banner"));
    expect(byLabel("Export list")).toBeNull();
    act(() => buttonByText("Export list", bar()!)!.click());
    const selectionCsv = await csvLines(1);
    expect(selectionCsv.slice(1).map((l) => l.split(",")[0])).toEqual(["Hero banner", "Care guide"]);
  });

  it("adds a typed tag to the selection and removes one it carries", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    clickWith(checkbox("Hero banner"));
    clickWith(checkbox("Side sleep"));
    act(() => buttonByText("Tag", bar()!)!.click());
    const input = await until(() => document.querySelector<HTMLInputElement>("#bulk-tag-input"));
    type(input, "Summer ");
    act(() => input.form!.requestSubmit());
    await until(() => (bulkCalls().length ? true : null));
    expect(bulkCalls()[0]).toEqual({ action: "add_tags", ids: ["a1", "a2"], tags: ["summer"] });
    await until(() => (document.querySelector("#bulk-tag-input") ? null : true));
    expect(vi.mocked(toast.success)).toHaveBeenCalledWith("Tagged 2 files “summer”");
    expect(selectedNames()).toEqual(["Hero banner", "Side sleep"]);

    act(() => buttonByText("Tag", bar()!)!.click());
    const remove = await until(() => byLabel<HTMLButtonElement>("Remove tag launch from 1 file"));
    expect(byLabel("Remove tag summer from 2 files")).not.toBeNull();
    act(() => remove.click());
    await until(() => (bulkCalls().length === 2 ? true : null));
    expect(bulkCalls()[1]).toEqual({ action: "remove_tags", ids: ["a1", "a2"], tags: ["launch"] });
    await until(() => (document.querySelector("#bulk-tag-input") ? null : true));
    expect(vi.mocked(toast.success)).toHaveBeenCalledWith("Removed “launch” from 1 file");

    type(search(), "summer");
    await until(() => (cards().length === 2 ? true : null));
    type(search(), "launch");
    expect(cards()).toHaveLength(0);
    expect(card("Hero banner")).toBeNull();
  });
});

describe("more files than one request holds", () => {
  const selectAllShots = async () => {
    await until(() => (badge("Shot 7") === "Unused" ? true : null));
    key(cardButton("Shot 7")!, "a", { ctrlKey: true });
    expect(bar()!.textContent).toContain("620 selected");
  };

  it("moves 620 files in requests of 500 and 120, with one toast for all", async () => {
    rows = many(620);
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await selectAllShots();
    press(buttonByText("Move to", bar()!)!, "Enter");
    act(() => menuItem("Products")!.click());
    await until(() => (bar() ? null : true));

    const calls = bulkCalls();
    expect(calls.map((c) => c.ids.length)).toEqual([500, 120]);
    expect(calls.every((c) => c.action === "move" && c.folderId === PRODUCTS.id)).toBe(true);
    expect(new Set(calls.flatMap((c) => c.ids)).size).toBe(620);
    expect(vi.mocked(toast.success).mock.calls).toEqual([["Moved 620 files to Products"]]);
    expect(toast.error).not.toHaveBeenCalled();
    expect(rows.every((r) => r.folder_id === PRODUCTS.id)).toBe(true);
  }, 30_000);

  it("stops at the chunk that fails, says what the earlier ones did, and reloads", async () => {
    rows = many(620);
    failBulkCall = 2;
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await selectAllShots();
    press(buttonByText("Move to", bar()!)!, "Enter");
    act(() => menuItem("Products")!.click());
    await until(() => (vi.mocked(toast.error).mock.calls.length ? true : null));

    expect(bulkCalls().map((c) => c.ids.length)).toEqual([500, 120]);
    expect(toast.error).toHaveBeenCalledWith("Moved 500 files to Products, then stopped", { description: "Database went away" });
    expect(toast.success).not.toHaveBeenCalled();
    await until(() => (reloaded() ? true : null));
    expect(rows.filter((r) => r.folder_id === PRODUCTS.id)).toHaveLength(500);
    expect(bar()!.textContent).toContain("620 selected");
  }, 30_000);

  it("deletes 620 files in two requests and merges what each kept, found gone or orphaned", async () => {
    rows = many(620);
    serverInUse = new Set(["b560", "b10"]);
    serverGone = new Set(["b300"]);
    serverOrphans = new Set(["b5"]);
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await selectAllShots();
    act(() => buttonByText("Delete", bar()!)!.click());
    const confirm = await dialog();
    expect(confirm.textContent).toContain("Delete 620 files permanently?");
    act(() => buttonByText("Delete 620", confirm)!.click());
    await until(() => (bar() ? null : true));

    expect(bulkCalls().map((c) => [c.action, c.ids.length])).toEqual([
      ["delete", 500],
      ["delete", 120],
    ]);
    expect(vi.mocked(toast.success).mock.calls).toEqual([
      [
        "Deleted 617 files",
        {
          description:
            "Kept 2 in use: Shot 560, Shot 10. 1 was already deleted. Couldn't remove the stored file for 1; its row is gone",
        },
      ],
    ]);
    expect(cards().map(nameOf)).toEqual(["Shot 560", "Shot 10"]);
  }, 30_000);
});

describe("before usage is known", () => {
  it("disables both Export buttons while usage loads, naming why, and exports real counts after", async () => {
    const release = holdUsage();
    await mount(<MediaPage initialData={seeded()} canEdit />);
    expect(exportButton()!.disabled).toBe(true);
    act(() => exportButton()!.parentElement!.focus());
    const tip = await until(() => document.querySelector('[role="tooltip"]'));
    expect(tip.textContent).toBe("Checking where files are used…");

    clickWith(checkbox("Hero banner"));
    expect(buttonByText("Export list", bar()!)!.disabled).toBe(true);
    expect(saved).toEqual([]);

    await release();
    await usageLoaded();
    const fromBar = buttonByText("Export list", bar()!)!;
    expect(fromBar.disabled).toBe(false);
    act(() => fromBar.click());
    const csv = await csvRows(0);
    expect(csv[1][0]).toBe("Hero banner");
    expect(csv[1][usesColumn]).toBe("1");
    expect(vi.mocked(toast.success)).toHaveBeenCalledWith("Exported 1 file to a CSV");
  });

  it("leaves the uses column blank and warns when usage couldn't load", async () => {
    usageAnswer = () => json({ error: "Usage index timed out" }, 500);
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await settledUsage();
    act(() => exportButton()!.click());
    const csv = await csvRows(0);

    expect(csv.slice(1).map((row) => row[0])).toEqual(["Hero banner", "Side sleep", "Care guide", "Pillow top"]);
    expect(csv.slice(1).map((row) => row[usesColumn])).toEqual(["", "", "", ""]);
    expect(toast.warning).toHaveBeenCalledWith("Exported 4 files to a CSV", {
      description: "Uses column left blank: couldn't check where files are used",
    });
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("keeps Delete disabled in the confirm and sends nothing while usage loads", async () => {
    const release = holdUsage();
    await mount(<MediaPage initialData={seeded()} canEdit />);
    clickWith(checkbox("Side sleep"));
    act(() => buttonByText("Delete", bar()!)!.click());
    const confirm = await dialog();

    expect(confirm.textContent).toContain("Checking where these files are used…");
    const deleteOne = buttonByText("Delete 1", confirm)!;
    expect(deleteOne.disabled).toBe(true);
    clickWith(deleteOne);
    expect(bulkCalls()).toEqual([]);

    await release();
    await until(() => (buttonByText("Delete 1", confirm)?.disabled === false ? true : null));
    expect(confirm.textContent).toContain("Delete 1 file permanently?");
    expect(bulkCalls()).toEqual([]);
  });

  it("says it couldn't check usage, keeps Delete disabled, and Try again loads it", async () => {
    let usageCalls = 0;
    usageAnswer = () => (usageCalls++ === 0 ? json({ error: "Usage index timed out" }, 500) : usageOk());
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await settledUsage();
    for (const name of ["Hero banner", "Side sleep", "Care guide"]) clickWith(checkbox(name));
    act(() => buttonByText("Delete", bar()!)!.click());
    const confirm = await dialog();

    expect(confirm.textContent).toContain("Couldn't check which of these files are in use.");
    expect(confirm.textContent).not.toContain("unused");
    const deleteAll = buttonByText("Delete 3", confirm)!;
    expect(deleteAll.disabled).toBe(true);
    clickWith(deleteAll);
    expect(bulkCalls()).toEqual([]);

    act(() => buttonByText("Try again", confirm)!.click());
    await until(() => (buttonByText("Delete 2", confirm) ? true : null));
    expect(usageCalls).toBe(2);
    expect(confirm.textContent).toContain("2 unused will be deleted. 1 is in use and will be kept:");
    expect(buttonByText("Delete 2", confirm)!.disabled).toBe(false);
    expect(bulkCalls()).toEqual([]);
  });
});

describe("delete results", () => {
  const deleteSelected = async (names: string[]) => {
    await usageLoaded();
    for (const name of names) clickWith(checkbox(name));
    act(() => buttonByText("Delete", bar()!)!.click());
    const confirm = await dialog();
    act(() => buttonByText(`Delete ${names.length}`, confirm)!.click());
    await until(() => (bar() ? null : true));
  };

  it("names files already deleted and stored files it couldn't remove, with the server's numbers", async () => {
    serverGone = new Set(["a3", "a4"]);
    serverOrphans = new Set(["a2"]);
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await deleteSelected(["Side sleep", "Care guide", "Pillow top"]);

    expect(bulkCalls()).toEqual([{ action: "delete", ids: ["a2", "a3", "a4"] }]);
    expect(toast.success).toHaveBeenCalledWith("Deleted 1 file", {
      description: "2 were already deleted. Couldn't remove the stored file for 1; its row is gone",
    });
    expect(cards().map(nameOf)).toEqual(["Hero banner"]);
  });

  it("says Already deleted, not an error, when every selected file was gone", async () => {
    serverGone = new Set(["a2", "a4"]);
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await deleteSelected(["Side sleep", "Pillow top"]);

    expect(vi.mocked(toast.success).mock.calls).toEqual([["Already deleted"]]);
    expect(toast.error).not.toHaveBeenCalled();
    expect(cards().map(nameOf)).toEqual(["Hero banner", "Care guide"]);
  });
});
