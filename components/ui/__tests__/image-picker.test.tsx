// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The media picker loads the library each time it opens, starts each open
 * with no search or filters, and attaches an uploaded file straight away.
 */

vi.mock("@/components/settings/select-from-drive-dialog", () => ({ SelectFromDriveDialog: () => null }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));

import { toast } from "sonner";
import { ImagePicker } from "../image-picker";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const asset = (id: string) => ({ id, name: `${id}.png`, hosted_url: `https://cdn.test/${id}.png`, created_at: "2026-11-01T00:00:00Z" });
const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response;

// Each library load waits until the test lets it land.
let loads: Array<(ids: string[]) => Promise<void>> = [];
let uploads: Array<(id: string) => Promise<void>> = [];
let uploadAnswer = (id: string) => json({ ok: true, asset: asset(id) });
const fetchMock = vi.fn((url: string, init?: RequestInit) => {
  if (url === "/api/media" && init?.method === "POST") {
    return new Promise<Response>((resolve) => uploads.push(async (id) => void resolve(uploadAnswer(id))));
  }
  if (url.startsWith("/api/media-assets")) {
    return new Promise<Response>((resolve) => loads.push(async (ids) => void resolve(json({ ok: true, assets: ids.map(asset) }))));
  }
  if (url === "/api/media/usage") return Promise.resolve(json({ ok: true, usages: {} }));
  return Promise.resolve(json({ ok: true, folders: [] }));
});

const selected = vi.fn();
let root: Root | null = null;
function mount(canUpload = true) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<ImagePicker canUpload={canUpload} onSelect={selected} />));
}
const flush = () => act(async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
});
const button = (text: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === text)!;
const dialogText = () => document.querySelector("[role=dialog]")?.textContent ?? "";
const open = async () => {
  await act(async () => button("Browse Media").click());
  await flush();
};
const close = async () => {
  await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  await flush();
};
const land = async (ids: string[]) => {
  await act(() => loads.shift()!(ids));
  await flush();
};
const names = () => [...document.querySelectorAll("[role=dialog] span[title]")].map((s) => s.textContent);
const search = () => document.querySelector<HTMLInputElement>("[role=dialog] input[type=text], [role=dialog] input[placeholder*='earch']")!;

beforeEach(() => {
  loads = [];
  uploads = [];
  uploadAnswer = (id) => json({ ok: true, asset: asset(id) });
  fetchMock.mockClear();
  selected.mockClear();
  vi.mocked(toast.success).mockClear();
  vi.mocked(toast.error).mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("ImagePicker", () => {
  it("loads the library each time it opens, and not while closed", async () => {
    mount();
    expect(loads).toHaveLength(0);
    await open();
    expect(loads).toHaveLength(1);
    await land(["a", "b"]);
    expect(names()).toEqual(["a.png", "b.png"]);
    await close();
    await open();
    expect(loads).toHaveLength(1);
  });

  it("starts each open with the search cleared", async () => {
    mount();
    await open();
    await land(["neck", "sleep"]);
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(search(), "neck");
      search().dispatchEvent(new InputEvent("input", { bubbles: true }));
    });
    expect(names()).toEqual(["neck.png"]);
    await close();
    await open();
    expect(search().value).toBe("");
    await land(["neck", "sleep"]);
    expect(names()).toEqual(["neck.png", "sleep.png"]);
  });

  const dropFile = async (name: string) => {
    const drop = new Event("drop", { bubbles: true, cancelable: true });
    const file = new File(["x"], name, { type: "image/png" });
    Object.assign(drop, { dataTransfer: { files: [file], types: ["Files"] } });
    await act(async () => void document.querySelector("[role=dialog]")!.dispatchEvent(drop));
    for (let i = 0; i < 50 && uploads.length === 0; i++) await act(() => new Promise((r) => setTimeout(r, 5)));
    await flush();
  };

  it("attaches a dropped file as soon as it is uploaded, and closes", async () => {
    mount();
    await open();
    await dropFile("fresh.png");
    await act(() => uploads.shift()!("fresh"));
    await flush();

    expect(selected).toHaveBeenCalledWith({ assetId: "fresh", url: "https://cdn.test/fresh.png", alt: null });
    expect(toast.success).toHaveBeenCalledWith("Image uploaded");
    expect(document.querySelector("[role=dialog]")).toBeNull();
  });

  it("attaches the file already in the library when the same file is dropped again, and says so", async () => {
    uploadAnswer = (id) =>
      ({
        ok: false,
        status: 409,
        json: async () => ({ error: `This file is already in the Media Library as "${id}.png".`, duplicate: { ...asset(id), alt_text: "Mpillow Basic" } }),
      }) as Response;
    mount();
    await open();
    await dropFile("copy of existing.png");
    await act(() => uploads.shift()!("existing"));
    await flush();

    expect(selected).toHaveBeenCalledWith({ assetId: "existing", url: "https://cdn.test/existing.png", alt: "Mpillow Basic" });
    expect(toast.success).toHaveBeenCalledWith("Already in the library: using the existing file");
    expect(toast.error).not.toHaveBeenCalled();
    expect(document.querySelector("[role=dialog]")).toBeNull();
  });

  it("stacks its heading above its buttons on a phone, and sets them side by side only from sm up", async () => {
    mount();
    await open();
    const title = [...document.querySelectorAll("[role=dialog] h2")].find((h) => h.textContent === "Select Asset")!;
    const header = title.parentElement!.parentElement!;
    expect(header.contains(button("Upload"))).toBe(true);
    const classes = [...header.classList];
    expect(classes).toContain("flex-col");
    expect(classes).toContain("sm:flex-row");
    expect(classes.filter((c) => c === "flex-row" || c === "items-center" || c === "justify-between")).toEqual([]);
  });

  it("offers no Upload, Drive or drop to a role with Media View only (no media-edit), and still picks from the library", async () => {
    mount(false);
    await open();
    await land(["a"]);
    expect(button("Upload")).toBeUndefined();
    expect(button("Drive")).toBeUndefined();
    expect(document.querySelector("[role=dialog] input[type=file]")).toBeNull();
    expect(dialogText()).toContain("Pick an image from the Media Library below.");
    expect(dialogText()).not.toContain("Upload or drop");

    const drop = new Event("drop", { bubbles: true, cancelable: true });
    Object.assign(drop, { dataTransfer: { files: [new File(["x"], "fresh.png", { type: "image/png" })], types: ["Files"] } });
    await act(async () => void document.querySelector("[role=dialog]")!.dispatchEvent(drop));
    await flush();
    expect(fetchMock.mock.calls.some(([url, init]) => url === "/api/media" && init?.method === "POST")).toBe(false);
    expect(dialogText()).not.toContain("Drop image to upload");

    await act(async () => [...document.querySelectorAll<HTMLButtonElement>("[role=dialog] button")].find((b) => b.textContent?.includes("a.png"))!.click());
    expect(selected).toHaveBeenCalledWith({ assetId: "a", url: "https://cdn.test/a.png", alt: null });
  });

  it("offers Upload and Drive to a role with Media: make changes (media-edit)", async () => {
    mount(true);
    await open();
    expect(button("Upload")).toBeDefined();
    expect(button("Drive")).toBeDefined();
    expect(document.querySelector("[role=dialog] input[type=file]")).not.toBeNull();
    expect(dialogText()).toContain("Upload or drop an image to attach it, or pick one below.");
  });

  it("shows the latest load when an older one lands after it", async () => {
    mount();
    await open();
    await close();
    await open();
    expect(loads).toHaveLength(2);
    const [older, newer] = loads;
    loads = [];
    await act(() => newer(["new"]));
    await flush();
    await act(() => older(["old"]));
    await flush();
    expect(names()).toEqual(["new.png"]);
  });
});
