// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { settle, until } from "@/components/block-editor/__tests__/dom";
import { buttonByText, byLabel, cardButton, json, menuItem, mount, press, unmount } from "./harness";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg/settings/media",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const { default: MediaPage } = await import("@/app/[lang]/settings/media/media-page");

const FOLDER = { id: "f1", name: "Campaign" };
const image = (id: string, name: string, fields: Record<string, unknown> = {}) => ({
  id,
  kind: "image",
  name,
  alt_text: "A pillow",
  hosted_url: `https://cdn.test/${id}.webp`,
  width: 1600,
  height: 1600,
  byte_size: 200_000,
  folder_id: null,
  tags: ["launch"],
  created_at: "2026-11-01T00:00:00Z",
  ...fields,
});
const ASSETS = [
  image("a1", "Hero shot", { drive_file_id: "d1", drive_url: "https://drive.google.com/file/d/d1/view" }),
  image("a2", "Hero copy"),
  image("a3", "Side shot", { folder_id: FOLDER.id }),
];
const heroUse = { type: "blog_featured", label: "Sleep guide", ref_id: "post-1" };

const seeded = () => ({
  assets: { ok: true as const, assets: ASSETS as never[] },
  folders: { ok: true as const, folders: [FOLDER] },
});

let fetchMock: MockInstance<typeof fetch>;
const writes = () =>
  fetchMock.mock.calls
    .filter(([, init]) => (init?.method ?? "GET") !== "GET")
    .map(([url, init]) => `${init!.method} ${String(url)}`);

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, "", "/en-sg/settings/media");
  fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
    const url = String(input);
    if (url === "/api/media/usage") return json({ ok: true, usages: {}, byAssetId: { a1: [heroUse] } });
    if (url === "/api/media-assets/duplicates") {
      return json({ ok: true, groups: [{ kind: "same", assetIds: ["a1", "a2"], suggestedKeeperId: "a1" }], unscanned: 4 });
    }
    if (url === "/api/media-assets/a1/usage") return json({ ok: true, usages: [heroUse] });
    if (url.endsWith("/usage")) return json({ ok: true, usages: [] });
    if (url === "/api/media-assets/a1") return json({ ok: true, asset: ASSETS[0], added_by: "Sam Tan" });
    if (url.startsWith("/api/site-settings")) {
      return json({ ok: true, settings: [{ key: "landing_hero", value: "https://cdn.test/a1.webp" }] });
    }
    return json({ ok: true });
  });
});

afterEach(async () => {
  await unmount();
  vi.restoreAllMocks();
});

const tab = (name: string) => [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.textContent?.startsWith(name))!;
const chooseTab = async (name: string) => {
  act(() => {
    tab(name).dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
  });
  await settle(20);
};
const sheet = () => document.querySelector<HTMLElement>('[data-slot="sheet-content"]');
const menuItems = () => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].map((m) => m.textContent?.trim());
const bar = () => document.querySelector<HTMLElement>('section[aria-label="Selected files"]');
const buttonsIn = (scope: ParentNode) => [...scope.querySelectorAll("button")].map((b) => b.textContent?.trim() ?? "");

describe("Media with media and not media-edit", () => {
  it("lists the files and folders with nothing to add, upload or file", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit={false} />);
    expect(cardButton("Hero shot")).not.toBeNull();
    expect(document.querySelector('nav[aria-label="Folders"]')?.textContent).toContain("Campaign");
    expect(buttonByText("Add media")).toBeNull();
    expect(buttonByText("New folder")).toBeNull();
    expect(byLabel("Folder options")).toBeNull();
    expect(byLabel("Folder actions for Campaign")).toBeNull();
    expect(writes()).toEqual([]);
  });

  it("ignores pasted files", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit={false} />);
    act(() => document.body.focus());
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", { value: { files: [new File(["x"], "paste.png", { type: "image/png" })] } });
    act(() => {
      document.dispatchEvent(event);
    });
    await settle(20);
    expect(event.defaultPrevented).toBe(false);
    expect(document.querySelector('[aria-label="Uploads"]')).toBeNull();
    expect(writes()).toEqual([]);
  });

  it("a file's menu opens, downloads and copies, but neither replaces nor deletes", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit={false} />);
    await until(() => (document.querySelector('[data-slot="uses-badge"]') ? true : null));
    press(byLabel("Actions for Hero shot")!, "Enter");
    await until(() => document.querySelector('[role="menu"]'));
    expect(menuItems()).toEqual(["Open", "Download", "Copy URL", "Open in Drive"]);
    expect(menuItem("Delete")).toBeNull();
    expect(menuItem("Replace everywhere")).toBeNull();
  });

  it("a file's details are read-only: fields disabled, no Save, Replace, Re-import or Delete", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit={false} />);
    act(() => cardButton("Hero shot")!.click());
    await until(() => (sheet()?.textContent?.includes("Sleep guide") ? true : null));
    const s = sheet()!;
    for (const id of ["#asset-name", "#asset-alt", "#asset-folder"]) {
      expect(s.querySelector(id)?.matches(":disabled"), id).toBe(true);
    }
    expect(s.querySelector("#asset-tag-input")).toBeNull();
    expect(s.querySelector('[aria-label="Remove tag launch"]')).toBeNull();
    expect(s.textContent).toContain("launch");
    for (const label of ["Save", "Replace everywhere", "Re-import from Drive", "Delete"]) {
      expect(buttonsIn(s), label).not.toContain(label);
    }
    expect(buttonsIn(s)).toEqual(expect.arrayContaining(["Download", "Copy URL"]));
    expect(writes()).toEqual([]);
  });

  it("a selection can be copied, downloaded or exported, not moved, tagged or deleted", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit={false} />);
    act(() => {
      byLabel("Select Hero shot")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });
    await until(() => bar());
    const actions = buttonsIn(bar()!);
    expect(actions).toEqual(expect.arrayContaining(["Copy URLs", "Download", "Export list"]));
    for (const label of ["Move to", "Tag", "Delete"]) expect(actions, label).not.toContain(label);
  });

  it("Duplicates shows the groups with no check, keep or merge", async () => {
    await mount(<MediaPage initialData={seeded()} initialTab="duplicates" canEdit={false} />);
    const group = await until(() => document.querySelector<HTMLElement>('section[data-group-kind="same"]'));
    expect(document.querySelector('[role="region"][aria-label="Check images for duplicates"]')).toBeNull();
    expect(group.querySelector('input[type="radio"]')).toBeNull();
    expect(buttonsIn(group).filter((t) => t.startsWith("Merge"))).toEqual([]);
    expect(writes()).toEqual([]);
  });

  it("Landing images shows each slot's image with nothing to choose or reset", async () => {
    await mount(<MediaPage initialData={seeded()} initialTab="landing" canEdit={false} />);
    await until(() => document.querySelector('section[aria-label="Landing images"] ul'));
    expect(document.querySelector('[aria-label^="Choose image for"]')).toBeNull();
    expect(document.querySelector('[aria-label^="Reset "]')).toBeNull();
    expect(document.querySelector('section[aria-label="Landing images"]')?.textContent).toContain("Custom");
    expect(writes()).toEqual([]);
  });

  it("with an empty library and no server read, it never asks the server to backfill", async () => {
    fetchMock.mockImplementation((input) =>
      String(input) === "/api/media-assets" ? json({ ok: true, assets: [] }) : json({ ok: true, usages: {}, byAssetId: {} }),
    );
    await mount(<MediaPage initialData={null} canEdit={false} />);
    await settle(20);
    expect(writes()).toEqual([]);
  });
});

describe("Media with media-edit", () => {
  it("offers Add media, folder actions, Delete and Choose image", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    expect(buttonByText("Add media")).not.toBeNull();
    expect(byLabel("Folder actions for Campaign")).not.toBeNull();
    press(byLabel("Actions for Hero shot")!, "Enter");
    await until(() => document.querySelector('[role="menu"]'));
    expect(menuItem("Delete")).not.toBeNull();
    press(document.querySelector('[role="menu"]')!, "Escape");
    await chooseTab("Landing images");
    await until(() => document.querySelector('[aria-label^="Choose image for"]'));
  });

  it("an empty library is backfilled once", async () => {
    fetchMock.mockImplementation((input) =>
      String(input) === "/api/media-assets" ? json({ ok: true, assets: [] }) : json({ ok: true, usages: {}, byAssetId: {} }),
    );
    await mount(<MediaPage initialData={null} canEdit />);
    await settle(20);
    expect(writes()).toEqual(["POST /api/media-assets"]);
  });
});
