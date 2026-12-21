// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { settle, until } from "@/components/block-editor/__tests__/dom";
import {
  accessibleName,
  badge,
  buttonByText,
  byLabel,
  byRole,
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

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/settings/media",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const { default: MediaPage } = await import("@/app/[lang]/settings/media/media-page");
const { LIBRARY_VIEW_KEY } = await import("@/app/[lang]/settings/media/library/use-library-view");

const CAMPAIGN = { id: "f-campaign", name: "Campaign" };
const PRODUCTS = { id: "f-products", name: "Products" };

const assets = [
  {
    id: "a1",
    kind: "image",
    name: "Hero banner",
    alt_text: "A grey Mpillow on a bed",
    hosted_url: "https://cdn.test/a1.webp",
    byte_size: 312_000,
    width: 2400,
    height: 1600,
    folder_id: CAMPAIGN.id,
    tags: ["launch"],
    created_at: "2026-11-03T00:00:00Z",
  },
  {
    id: "a2",
    kind: "image",
    name: "Side sleep",
    alt_text: null,
    hosted_url: "https://cdn.test/a2.webp",
    byte_size: 90_000,
    folder_id: CAMPAIGN.id,
    tags: [],
    created_at: "2026-11-02T00:00:00Z",
  },
  {
    id: "a3",
    kind: "pdf",
    name: "Care guide",
    hosted_url: null,
    drive_url: "https://drive.google.com/file/d/p1/view",
    drive_file_id: "p1",
    byte_size: 2_400_000,
    folder_id: null,
    tags: ["care"],
    created_at: "2026-11-01T00:00:00Z",
  },
];

const seeded = { assets: { ok: true as const, assets }, folders: { ok: true as const, folders: [CAMPAIGN, PRODUCTS] } };

let fetchMock: MockInstance<typeof fetch>;
const calls = (method: string, url: string) =>
  fetchMock.mock.calls.filter(([u, i]) => String(u) === url && (i?.method ?? "GET") === method);

beforeEach(() => {
  window.localStorage.clear();
  vi.spyOn(window, "prompt").mockImplementation(() => {
    throw new Error("window.prompt used");
  });
  vi.spyOn(window, "confirm").mockImplementation(() => {
    throw new Error("window.confirm used");
  });
  fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url === "/api/media/usage") return json({ ok: true, usages: {}, byAssetId: { a1: [{ type: "product_image", label: "Product", ref_id: "p" }] } });
    if (url.startsWith("/api/site-settings?keys=")) return json({ ok: true, settings: [{ key: "landing_hero", value: "https://cdn.test/a1.webp" }] });
    if (url === "/api/media-folders" && method === "POST") return json({ ok: true, folder: { id: "f-new", name: "Shoot 2026" } });
    if (url.startsWith("/api/media-folders/") && method === "PATCH") return json({ ok: true, folder: { id: CAMPAIGN.id, name: "Campaign 2026" } });
    if (url.match(/\/usage$/)) return json({ ok: true, usages: [] });
    return json({ ok: true });
  });
});

afterEach(async () => {
  await unmount();
  vi.restoreAllMocks();
});

const railItem = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('nav[aria-label="Folders"] li > button')].find(
    (b) => b.querySelector("span")?.textContent === label,
  ) ?? null;
const railCount = (label: string) => railItem(label)?.querySelector("span:last-child")?.textContent ?? null;
const visibleNames = () => cards().map((li) => li.querySelector('[data-slot="asset-name"]')?.textContent);
const status = () => document.querySelector('[role="status"]')?.textContent;

describe("library grid", () => {
  it("makes every card a button and gives every menu trigger and icon-only button a name", async () => {
    await mount(<MediaPage initialData={seeded} canEdit />);

    expect(cards()).toHaveLength(3);
    for (const { name } of assets) {
      const button = cardButton(name)!;
      expect(button.tagName).toBe("BUTTON");
      expect(button.type).toBe("button");
      expect(byLabel(`Actions for ${name}`)?.tagName).toBe("BUTTON");
    }
    for (const button of document.querySelectorAll("button")) {
      expect(accessibleName(button), button.outerHTML.slice(0, 120)).not.toBe("");
    }
  });

  it("names the folder, kind, usage, tag and sort comboboxes by label, not by their value", async () => {
    await mount(<MediaPage initialData={seeded} canEdit />);
    for (const name of ["Folder", "Kind", "Usage", "Tag", "Sort"]) {
      expect(byRole("combobox", name), name).toHaveLength(1);
    }
    const comboboxes = [...document.querySelectorAll('[role="combobox"]')];
    expect(comboboxes).toHaveLength(5);
    for (const combobox of comboboxes) {
      expect(combobox.getAttribute("aria-label") ?? combobox.getAttribute("aria-labelledby"), combobox.outerHTML.slice(0, 120)).toBeTruthy();
    }
  });

  it("shows kind, dimensions and size on each card", async () => {
    await mount(<MediaPage initialData={seeded} canEdit />);
    expect(card("Hero banner")!.textContent).toContain("2400×1600 · 312 KB");
    expect(card("Care guide")!.textContent).toContain("PDF · Drive link");
    await until(() => (badge("Hero banner") === "1 use" ? true : null));
    expect(badge("Care guide")).toBe("Unused");
  });

  it("opens the actions menu from the keyboard and closes it with Escape", async () => {
    await mount(<MediaPage initialData={seeded} canEdit />);
    const trigger = byLabel<HTMLButtonElement>("Actions for Hero banner")!;
    expect(trigger.tabIndex).toBe(0);
    expect(trigger.disabled).toBe(false);
    press(trigger, "Enter");
    await until(() => document.querySelector('[role="menu"]'));
    expect(menuItem("Copy URL")).not.toBeNull();
    expect(menuItem("Delete")).not.toBeNull();

    press(document.activeElement ?? document.body, "Escape");
    await until(() => (document.querySelector('[role="menu"]') ? null : true));
  });

  it("opens a file's details from its card", async () => {
    await mount(<MediaPage initialData={seeded} canEdit />);
    act(() => cardButton("Care guide")!.click());
    const dialog = await until(() => document.querySelector('[role="dialog"]'));
    expect(dialog.textContent).toContain("Care guide");
  });
});

describe("folder rail", () => {
  it("lists All media, Unfiled and each folder with its count", async () => {
    await mount(<MediaPage initialData={seeded} canEdit />);
    expect(railCount("All media")).toBe("3");
    expect(railCount("Unfiled")).toBe("1");
    expect(railCount("Campaign")).toBe("2");
    expect(railCount("Products")).toBe("0");

    act(() => railItem("Unfiled")!.click());
    expect(visibleNames()).toEqual(["Care guide"]);
    expect(railItem("Unfiled")!.getAttribute("aria-current")).toBe("true");
  });

  it("creates a folder from a labelled inline field", async () => {
    await mount(<MediaPage initialData={seeded} canEdit />);
    act(() => buttonByText("New folder", document.querySelector('nav[aria-label="Folders"]')!)!.click());
    const input = document.querySelector<HTMLInputElement>("#new-folder-name")!;
    expect(document.querySelector('label[for="new-folder-name"]')?.textContent).toBe("New folder name");
    type(input, "Shoot 2026");
    act(() => input.form!.requestSubmit());
    await until(() => railItem("Shoot 2026"));

    expect(JSON.parse(String(calls("POST", "/api/media-folders")[0][1]!.body))).toEqual({ name: "Shoot 2026" });
    expect(railItem("Shoot 2026")!.getAttribute("aria-current")).toBe("true");
    expect(railCount("Shoot 2026")).toBe("0");
  });

  it("renames a folder in a dialog", async () => {
    await mount(<MediaPage initialData={seeded} canEdit />);
    press(byLabel("Folder actions for Campaign")!, "Enter");
    act(() => menuItem("Rename")!.click());
    const input = await until(() => document.querySelector<HTMLInputElement>('[role="dialog"] #folder-name-field'));
    expect(input.value).toBe("Campaign");
    type(input, "Campaign 2026");
    act(() => input.form!.requestSubmit());
    await until(() => railItem("Campaign 2026"));

    expect(calls("PATCH", `/api/media-folders/${CAMPAIGN.id}`)).toHaveLength(1);
    expect(railItem("Campaign")).toBeNull();
  });

  it("deletes a folder after a confirm naming how many files go to Unfiled", async () => {
    await mount(<MediaPage initialData={seeded} canEdit />);
    press(byLabel("Folder actions for Campaign")!, "Enter");
    act(() => menuItem("Delete")!.click());
    const dialog = await until(() => document.querySelector('[role="dialog"]'));
    expect(dialog.textContent).toContain("Its 2 files move to Unfiled");
    expect(calls("DELETE", `/api/media-folders/${CAMPAIGN.id}`)).toHaveLength(0);

    act(() => buttonByText("Delete folder", dialog)!.click());
    await until(() => (railItem("Campaign") ? null : true));
    expect(calls("DELETE", `/api/media-folders/${CAMPAIGN.id}`)).toHaveLength(1);
    expect(railCount("Unfiled")).toBe("3");
  });

  it("uses no window.prompt or window.confirm anywhere on the media page", () => {
    const dir = join(process.cwd(), "app/[lang]/settings/media");
    const sources = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter(
      (f) => /\.tsx?$/.test(f) && !f.includes("__tests__"),
    );
    expect(sources.length).toBeGreaterThan(5);
    for (const file of sources) {
      expect(readFileSync(join(dir, file), "utf8"), file).not.toMatch(/\b(prompt|confirm)\(/);
    }
  });
});

describe("toolbar", () => {
  it("searches name, alt text and tags, shows a chip, and clears it", async () => {
    await mount(<MediaPage initialData={seeded} canEdit />);
    const search = document.querySelector<HTMLInputElement>('input[aria-label="Search media"]')!;
    expect(search.placeholder).toBe("Search name, alt text or tag");

    type(search, "LAUNCH");
    expect(visibleNames()).toEqual(["Hero banner"]);
    expect(status()).toBe("1 file");

    type(search, "grey mpillow");
    expect(visibleNames()).toEqual(["Hero banner"]);

    act(() => byLabel("Remove filter Search: grey mpillow")!.click());
    expect(visibleNames()).toHaveLength(3);
    expect(status()).toBe("3 files");
  });

  it("shows No files match with a Clear filters button that brings the files back", async () => {
    await mount(<MediaPage initialData={seeded} canEdit />);
    type(document.querySelector<HTMLInputElement>('input[aria-label="Search media"]')!, "nothing like this");
    expect(cards()).toHaveLength(0);
    const empty = [...document.querySelectorAll("h2")].find((h) => h.textContent === "No files match")!;
    expect(empty).toBeTruthy();
    act(() => buttonByText("Clear filters", empty.parentElement!)!.click());
    expect(cards()).toHaveLength(3);
  });

  it("filters by usage, including Missing alt text", async () => {
    await mount(<MediaPage initialData={seeded} canEdit />);
    await until(() => (badge("Hero banner") === "1 use" ? true : null));
    press(byRole("combobox", "Usage")[0], "Enter");
    act(() => menuItem("Missing alt text")!.click());
    expect(visibleNames()).toEqual(["Side sleep"]);
    expect(byLabel("Remove filter Usage: Missing alt text")).not.toBeNull();
  });

  it("switches to a list whose headers sort, and remembers the list view", async () => {
    await mount(<MediaPage initialData={seeded} canEdit />);
    act(() => byLabel("List view")!.click());
    expect(window.localStorage.getItem(LIBRARY_VIEW_KEY)).toBe("list");
    const rowNames = () => [...document.querySelectorAll("tbody tr td:nth-child(2) button")].map((b) => b.textContent);
    expect(rowNames()).toEqual(["Hero banner", "Side sleep", "Care guide"]);

    act(() => buttonByText("Size", document.querySelector("thead")!)!.click());
    expect(rowNames()).toEqual(["Care guide", "Hero banner", "Side sleep"]);
    expect(buttonByText("Size", document.querySelector("thead")!)!.closest("th")!.getAttribute("aria-sort")).toBe("descending");

    act(() => buttonByText("Name", document.querySelector("thead")!)!.click());
    expect(rowNames()).toEqual(["Care guide", "Hero banner", "Side sleep"]);
    act(() => buttonByText("Name", document.querySelector("thead")!)!.click());
    expect(rowNames()).toEqual(["Side sleep", "Hero banner", "Care guide"]);

    await unmount();
    await mount(<MediaPage initialData={seeded} canEdit />);
    expect(document.querySelector("table")).not.toBeNull();
    expect(cards()).toHaveLength(0);
  });
});

describe("landing images tab", () => {
  it("picks a slot image from a searchable picker", async () => {
    await mount(<MediaPage initialData={seeded} initialTab="landing" canEdit />);
    act(() => byLabel("Choose image for Founder")!.click());
    const dialog = await until(() => document.querySelector('[role="dialog"]'));
    const picks = () => [...dialog.querySelectorAll<HTMLButtonElement>("button[aria-pressed]")].map((b) => b.getAttribute("aria-label"));
    expect(picks()).toEqual(["Hero banner", "Side sleep"]);

    type(dialog.querySelector<HTMLInputElement>('input[aria-label="Search images"]')!, "side");
    expect(picks()).toEqual(["Side sleep"]);

    act(() => dialog.querySelector<HTMLButtonElement>('button[aria-label="Side sleep"]')!.click());
    await until(() => (calls("PUT", "/api/site-settings").length ? true : null));
    expect(JSON.parse(String(calls("PUT", "/api/site-settings")[0][1]!.body))).toEqual({
      key: "landing_founder",
      value: "https://cdn.test/a2.webp",
      media_asset_id: "a2",
    });
  });

  it("resets a slot after a confirm dialog", async () => {
    await mount(<MediaPage initialData={seeded} initialTab="landing" canEdit />);
    const reset = await until(() => byLabel<HTMLButtonElement>("Reset Hero to the default image"));
    act(() => reset.click());
    const dialog = await until(() => document.querySelector('[role="dialog"]'));
    expect(calls("DELETE", "/api/site-settings?key=landing_hero")).toHaveLength(0);

    act(() => buttonByText("Reset to default", dialog)!.click());
    await until(() => (calls("DELETE", "/api/site-settings?key=landing_hero").length ? true : null));
    await settle(20);
    expect(byLabel("Reset Hero to the default image")).toBeNull();
  });
});

describe("tabs", () => {
  const tab = (name: string) => [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.textContent === name)!;
  const choose = (name: string) =>
    act(() => {
      tab(name).dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    });

  it("keeps the library's folder and search when switching to Landing images and back", async () => {
    await mount(<MediaPage initialData={seeded} canEdit />);
    act(() => railItem("Campaign")!.click());
    type(document.querySelector<HTMLInputElement>('input[aria-label="Search media"]')!, "side");
    expect(visibleNames()).toEqual(["Side sleep"]);

    choose("Landing images");
    await until(() => byLabel("Choose image for Hero"));
    expect(tab("Landing images").getAttribute("aria-selected")).toBe("true");
    expect(new URL(window.location.href).searchParams.get("tab")).toBe("landing");

    choose("Library");
    expect(tab("Library").getAttribute("aria-selected")).toBe("true");
    expect(document.querySelector<HTMLInputElement>('input[aria-label="Search media"]')!.value).toBe("side");
    expect(railItem("Campaign")!.getAttribute("aria-current")).toBe("true");
    expect(visibleNames()).toEqual(["Side sleep"]);
  });
});
