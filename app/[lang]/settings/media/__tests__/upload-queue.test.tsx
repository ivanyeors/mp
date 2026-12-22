// @vitest-environment jsdom
import { createHash } from "node:crypto";
import { act, StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { toast } from "sonner";
import { settle, until } from "@/components/block-editor/__tests__/dom";
import { buttonByText, byLabel, cards, json, menuItem, mount, press, unmount } from "./harness";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/settings/media",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const { default: MediaPage } = await import("@/app/[lang]/settings/media/media-page");

const CAMPAIGN = { id: "f-campaign", name: "Campaign-24" };
const HERO = {
  id: "a1",
  kind: "image",
  name: "Hero.webp",
  alt_text: "A grey Mpillow on a bed",
  hosted_url: "https://cdn.test/a1.webp",
  folder_id: CAMPAIGN.id,
  tags: [],
  created_at: "2026-11-03T00:00:00Z",
};
const SIDE = { ...HERO, id: "a2", name: "Side sleep", hosted_url: "https://cdn.test/a2.webp", folder_id: null, created_at: "2026-11-02T00:00:00Z" };
const seeded = {
  assets: { ok: true as const, assets: [HERO, SIDE] },
  folders: { ok: true as const, folders: [CAMPAIGN] },
};

type Answer = { status: number; body: unknown };
let sent: FormData[];
let answer: (form: FormData, call: number) => Answer;

class FakeXhr {
  upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  status = 0;
  responseText = "";
  open(method: string, url: string) {
    expect(`${method} ${url}`).toBe("POST /api/media");
  }
  send(form: FormData) {
    sent.push(form);
    const reply = answer(form, sent.length);
    setTimeout(() => {
      this.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 2 });
      this.status = reply.status;
      this.responseText = JSON.stringify(reply.body);
      this.onload?.();
    }, 0);
  }
}

const uploaded = (form: FormData) => {
  const file = form.get("file") as File;
  return {
    status: 200,
    body: {
      ok: true,
      asset: {
        id: `new-${file.name}`,
        kind: "image",
        name: file.name,
        hosted_url: `https://cdn.test/${file.name}.webp`,
        folder_id: form.get("folder_id"),
        tags: [],
        created_at: "2026-12-05T08:00:00Z",
      },
    },
  };
};

let fetchMock: MockInstance<typeof fetch>;

beforeEach(() => {
  window.localStorage.clear();
  sent = [];
  answer = uploaded;
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
  URL.createObjectURL = vi.fn((file: Blob) => `blob:preview/${(file as File).name}`);
  URL.revokeObjectURL = vi.fn();
  fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
    const url = String(input);
    if (url === "/api/media/usage") return json({ ok: true, usages: {}, byAssetId: {} });
    if (url.match(/\/usage$/)) return json({ ok: true, usages: [] });
    return json({ ok: true });
  });
});

afterEach(async () => {
  await unmount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.mocked(toast.warning).mockClear();
});

const image = (name: string, bytes = name) => new File([bytes], name, { type: "image/png" });
const pdf = (name: string) => new File([name], name, { type: "application/pdf" });
const zone = () => document.querySelector<HTMLElement>('[data-slot="upload-drop-zone"]')!;
const panel = () => document.querySelector<HTMLElement>('section[aria-label="Uploads"]');
const rows = () => [...(panel()?.querySelectorAll<HTMLLIElement>("li") ?? [])];
const row = (name: string) => rows().find((li) => li.querySelector("p")?.textContent === name) ?? null;
const heading = () => panel()?.querySelector("h2")?.textContent;
const visibleNames = () => cards().map((li) => li.querySelector('[data-slot="asset-name"]')?.textContent);
const railItem = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('nav[aria-label="Folders"] li > button')].find(
    (b) => b.querySelector("span")?.textContent === label,
  )!;

function fire(target: EventTarget, type: string, payload: Record<string, unknown>) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  for (const [key, value] of Object.entries(payload)) Object.defineProperty(event, key, { value });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

const dragFiles = (files: File[]) => ({ dataTransfer: { types: ["Files"], files, dropEffect: "none" } });

async function drop(files: File[]) {
  fire(zone(), "dragenter", dragFiles(files));
  fire(zone(), "drop", dragFiles(files));
}

const paste = (target: EventTarget, files: File[]) => fire(target, "paste", { clipboardData: { files } });
const toggle = () => panel()?.querySelector<HTMLButtonElement>("button[aria-expanded]") ?? null;

const allSettled = () => until(() => (rows().length > 0 && rows().every((li) => li.dataset.status !== "hashing" && li.dataset.status !== "uploading") ? true : null));

describe("adding many files to the library", () => {
  it("shows a drop target naming where files go, then queues the images and says how many weren't", async () => {
    await mount(<MediaPage initialData={seeded} canEdit />);
    fire(zone(), "dragenter", dragFiles([]));
    expect(document.querySelector('[data-slot="upload-drop-target"]')?.textContent).toContain("Drop to upload to the library");
    fire(zone(), "dragleave", dragFiles([]));
    expect(document.querySelector('[data-slot="upload-drop-target"]')).toBeNull();

    act(() => railItem("Campaign-24").click());
    fire(zone(), "dragenter", dragFiles([]));
    expect(document.querySelector('[data-slot="upload-drop-target"]')?.textContent).toContain("Drop to upload to Campaign-24");

    fire(zone(), "drop", dragFiles([image("shoot-1.png"), pdf("brief.pdf"), image("shoot-2.png")]));
    expect(document.querySelector('[data-slot="upload-drop-target"]')).toBeNull();
    expect(rows().map((li) => li.querySelector("p")?.textContent)).toEqual(["shoot-1.png", "shoot-2.png"]);
    expect(toast.warning).toHaveBeenCalledWith("1 file wasn't an image, so it wasn't added.");

    await allSettled();
    expect(sent.map((f) => (f.get("file") as File).name).sort()).toEqual(["shoot-1.png", "shoot-2.png"]);
    expect(heading()).toBe("2 uploaded");
  });

  it("ignores a drag that carries no files", async () => {
    await mount(<MediaPage initialData={seeded} canEdit />);
    fire(zone(), "dragenter", { dataTransfer: { types: ["text/plain"], files: [] } });
    expect(document.querySelector('[data-slot="upload-drop-target"]')).toBeNull();
  });

  it("sends the folder being viewed and the original file's SHA-256, and none for Unfiled", async () => {
    await mount(<MediaPage initialData={seeded} canEdit />);
    act(() => railItem("Campaign-24").click());
    await drop([image("in-folder.png", "folder bytes")]);
    await allSettled();
    expect(sent[0].get("folder_id")).toBe(CAMPAIGN.id);
    expect(sent[0].get("content_sha256")).toBe(createHash("sha256").update("folder bytes").digest("hex"));

    act(() => railItem("Unfiled").click());
    await drop([image("unfiled.png")]);
    await until(() => (sent.length === 2 ? true : null));
    expect(sent[1].get("folder_id")).toBeNull();
  });

  it("uploads every file picked from Add media › Upload files", async () => {
    await mount(<MediaPage initialData={seeded} canEdit />);
    act(() => railItem("Campaign-24").click());
    press(buttonByText("Add media")!, "Enter");
    expect(await until(() => menuItem("Upload files"))).not.toBeNull();
    press(document.activeElement ?? document.body, "Escape");

    const input = document.querySelector<HTMLInputElement>('input[data-slot="upload-files-input"]')!;
    expect(input.multiple).toBe(true);
    expect(input.accept).toBe("image/*");
    Object.defineProperty(input, "files", { value: [image("one.png"), image("two.png")], configurable: true });
    fire(input, "change", {});
    await allSettled();
    expect(sent.map((f) => f.get("folder_id"))).toEqual([CAMPAIGN.id, CAMPAIGN.id]);
  });

  it("puts each new file at the top of the grid as it finishes, without reloading the library", async () => {
    await mount(<MediaPage initialData={seeded} canEdit />);
    expect(visibleNames()).toEqual(["Hero.webp", "Side sleep"]);
    await drop([image("fresh.png")]);
    await allSettled();
    expect(visibleNames()).toEqual(["fresh.png", "Hero.webp", "Side sleep"]);
    expect(fetchMock.mock.calls.filter(([u]) => String(u) === "/api/media-assets")).toHaveLength(0);
  });

  it("checks for duplicates again once per finished batch, not once per file", async () => {
    await mount(<MediaPage initialData={seeded} canEdit />);
    const duplicateReads = () => fetchMock.mock.calls.filter(([u]) => String(u) === "/api/media-assets/duplicates").length;
    await until(() => (duplicateReads() > 0 ? true : null));
    const before = duplicateReads();
    await drop([image("one.png"), image("two.png"), image("three.png")]);
    await allSettled();
    await settle(20);
    expect(duplicateReads()).toBe(before + 1);
  });

  it("queues images pasted anywhere on the page while nothing editable has focus", async () => {
    await mount(<MediaPage initialData={seeded} canEdit />);
    act(() => document.body.focus());
    expect(document.activeElement).toBe(document.body);

    const pasted = paste(document, [image("pasted.png")]);
    expect(pasted.defaultPrevented).toBe(true);
    expect(rows().map((li) => li.querySelector("p")?.textContent)).toEqual(["pasted.png"]);
    await allSettled();
  });

  it("leaves a paste alone while the search field has focus", async () => {
    await mount(<MediaPage initialData={seeded} canEdit />);
    const search = byLabel<HTMLInputElement>("Search media")!;
    act(() => search.focus());
    expect(document.activeElement).toBe(search);

    expect(paste(document, [image("into-search.png")]).defaultPrevented).toBe(false);
    expect(paste(search, [image("into-search.png")]).defaultPrevented).toBe(false);
    await settle(20);
    expect(panel()).toBeNull();
    expect(sent).toHaveLength(0);
  });

  it("leaves a paste alone inside an open dialog and on the Landing images tab", async () => {
    await mount(<MediaPage initialData={seeded} canEdit />);
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    const button = document.createElement("button");
    dialog.append(button);
    document.body.append(dialog);
    act(() => button.focus());
    paste(button, [image("into-dialog.png")]);
    paste(document, [image("into-dialog.png")]);
    expect(panel()).toBeNull();
    dialog.remove();
    await unmount();

    await mount(<MediaPage initialData={seeded} initialTab="landing" canEdit />);
    act(() => document.body.focus());
    expect(paste(document, [image("on-landing.png")]).defaultPrevented).toBe(false);
    await settle(20);
    expect(panel()).toBeNull();
    expect(sent).toHaveLength(0);
  });

  it("shows no drop target and queues nothing when a thumbnail from the page is dragged", async () => {
    await mount(<MediaPage initialData={seeded} canEdit />);
    const thumbnail = cards()[0];
    fire(thumbnail, "dragstart", dragFiles([]));
    fire(zone(), "dragenter", dragFiles([image("Hero.webp")]));
    expect(document.querySelector('[data-slot="upload-drop-target"]')).toBeNull();
    const dropped = fire(zone(), "drop", dragFiles([image("Hero.webp")]));
    expect(dropped.defaultPrevented).toBe(false);
    fire(thumbnail, "dragend", dragFiles([]));
    await settle(20);
    expect(panel()).toBeNull();
    expect(sent).toHaveLength(0);

    fire(zone(), "dragenter", dragFiles([]));
    expect(document.querySelector('[data-slot="upload-drop-target"]')).not.toBeNull();
    fire(zone(), "drop", dragFiles([image("from-desktop.png")]));
    expect(rows().map((li) => li.querySelector("p")?.textContent)).toEqual(["from-desktop.png"]);
    await allSettled();
  });

  it("stops on a file already in the library: Upload anyway re-sends with allow_duplicate=1", async () => {
    answer = (form, call) =>
      call === 1
        ? { status: 409, body: { error: 'This file is already in the Media Library as "Hero.webp".', duplicate: HERO } }
        : uploaded(form);
    await mount(<MediaPage initialData={seeded} canEdit />);
    await drop([image("hero copy.png")]);
    await allSettled();

    const dup = row("hero copy.png")!;
    expect(dup.textContent).toContain('Already in the library as "Hero.webp"');
    expect(buttonByText("Use existing", dup)).not.toBeNull();
    expect(buttonByText("Upload anyway", dup)).not.toBeNull();
    expect(heading()).toBe("1 already in library");
    expect(panel()!.querySelector('[role="status"]')!.textContent).toContain('hero copy.png: Already in the library as "Hero.webp".');
    expect(sent[0].get("allow_duplicate")).toBeNull();

    act(() => buttonByText("Upload anyway", dup)!.click());
    await until(() => (row("hero copy.png")?.dataset.status === "done" ? true : null));
    expect(sent).toHaveLength(2);
    expect(sent[1].get("allow_duplicate")).toBe("1");
    expect(sent[1].get("content_sha256")).toBe(sent[0].get("content_sha256"));
    expect(row("hero copy.png")!.textContent).toContain("Uploaded");
    expect(heading()).toBe("1 uploaded");
    expect(visibleNames()[0]).toBe("hero copy.png");
  });

  it("opens the existing file on Use existing, without claiming an upload", async () => {
    answer = () => ({ status: 409, body: { error: "dup", duplicate: HERO } });
    await mount(<MediaPage initialData={seeded} canEdit />);
    await drop([image("hero copy.png")]);
    await allSettled();

    act(() => buttonByText("Use existing", row("hero copy.png")!)!.click());
    const sheet = await until(() => document.querySelector('[role="dialog"]'));
    expect(sheet.textContent).toContain("Hero.webp");
    expect(row("hero copy.png")!.dataset.status).toBe("done");
    expect(row("hero copy.png")!.textContent).toContain("Using the file already in the library");
    expect(row("hero copy.png")!.textContent).not.toContain("Uploaded");
    expect(heading()).toBe("1 already in library");
    expect(sent).toHaveLength(1);
    expect(visibleNames()).toEqual(["Hero.webp", "Side sleep"]);
  });

  it("shows a failure with Retry, announces it, and clears finished rows", async () => {
    answer = (form, call) => (call === 1 ? { status: 500, body: { error: "Input buffer contains unsupported image format" } } : uploaded(form));
    await mount(<MediaPage initialData={seeded} canEdit />);
    await drop([image("broken.png")]);
    await allSettled();

    expect(row("broken.png")!.textContent).toContain("Input buffer contains unsupported image format");
    expect(panel()!.querySelector('[role="status"]')!.textContent).toBe("broken.png: Input buffer contains unsupported image format.");
    expect(panel()!.querySelector('[role="status"]')!.textContent).not.toContain("..");
    expect(heading()).toBe("1 failed");

    act(() => buttonByText("Retry", row("broken.png")!)!.click());
    await until(() => (row("broken.png")?.dataset.status === "done" ? true : null));
    expect(sent).toHaveLength(2);
    expect(panel()!.querySelector('[role="status"]')!.textContent).toBe("");

    act(() => buttonByText("Clear finished", panel()!)!.click());
    expect(panel()).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview/broken.png");
  });

  it("folds down to its header and back, still counting and announcing while folded", async () => {
    answer = (form, call) => (call === 1 ? { status: 500, body: { error: "Storage is full" } } : uploaded(form));
    await mount(<MediaPage initialData={seeded} canEdit />);
    fire(zone(), "drop", dragFiles([image("first.png"), image("second.png")]));
    expect(toggle()!.getAttribute("aria-label")).toBe("Hide uploads");
    expect(toggle()!.getAttribute("aria-expanded")).toBe("true");
    const list = panel()!.querySelector("ul")!;
    expect(toggle()!.getAttribute("aria-controls")).toBe(list.id);
    expect(list.hidden).toBe(false);

    act(() => toggle()!.click());
    expect(toggle()!.getAttribute("aria-label")).toBe("Show uploads");
    expect(toggle()!.getAttribute("aria-expanded")).toBe("false");
    expect(panel()!.querySelector("ul")!.hidden).toBe(true);
    expect(heading()).toBe("Uploading · 0 of 2 finished");

    await allSettled();
    expect(heading()).toBe("1 uploaded · 1 failed");
    expect(panel()!.querySelector('[role="status"]')!.textContent).toBe("first.png: Storage is full.");
    expect(panel()!.querySelector("ul")!.hidden).toBe(true);

    act(() => toggle()!.click());
    expect(toggle()!.getAttribute("aria-expanded")).toBe("true");
    expect(panel()!.querySelector("ul")!.hidden).toBe(false);
  });

  it("keeps its own previews from being dragged back onto the grid", async () => {
    await mount(<MediaPage initialData={seeded} canEdit />);
    await drop([image("one.png"), image("two.png")]);
    await allSettled();
    const previews = [...panel()!.querySelectorAll("img")];
    expect(previews).toHaveLength(2);
    expect(previews.map((img) => img.getAttribute("draggable"))).toEqual(["false", "false"]);
  });

  it("opens again for a new batch after being folded and cleared, but stays folded for files added mid-batch", async () => {
    await mount(<MediaPage initialData={seeded} canEdit />);
    fire(zone(), "drop", dragFiles([image("first.png")]));
    act(() => toggle()!.click());
    expect(row("first.png")!.dataset.status).toMatch(/^(hashing|uploading)$/);
    fire(zone(), "drop", dragFiles([image("second.png")]));
    expect(toggle()!.getAttribute("aria-expanded")).toBe("false");
    await allSettled();
    expect(heading()).toBe("2 uploaded");
    expect(toggle()!.getAttribute("aria-expanded")).toBe("false");

    act(() => buttonByText("Clear finished", panel()!)!.click());
    expect(panel()).toBeNull();
    fire(zone(), "drop", dragFiles([image("next-batch.png")]));
    expect(toggle()!.getAttribute("aria-expanded")).toBe("true");
    expect(panel()!.querySelector("ul")!.hidden).toBe(false);
    await allSettled();
  });

  it("opens when a folded upload turns out to be a duplicate that needs a decision", async () => {
    answer = () => ({ status: 409, body: { error: "dup", duplicate: HERO } });
    await mount(<MediaPage initialData={seeded} canEdit />);
    fire(zone(), "drop", dragFiles([image("hero copy.png")]));
    act(() => toggle()!.click());
    expect(panel()!.querySelector("ul")!.hidden).toBe(true);

    await allSettled();
    expect(row("hero copy.png")!.dataset.status).toBe("duplicate");
    expect(toggle()!.getAttribute("aria-expanded")).toBe("true");
    expect(panel()!.querySelector("ul")!.hidden).toBe(false);
    expect(buttonByText("Use existing", row("hero copy.png")!)).not.toBeNull();
  });

  it("frees every preview when the page goes away, and none before, even under StrictMode", async () => {
    await mount(
      <StrictMode>
        <MediaPage initialData={seeded} canEdit />
      </StrictMode>,
    );
    await drop([image("kept-1.png"), image("kept-2.png")]);
    expect(rows()).toHaveLength(2);
    await settle(20);
    expect(panel()!.querySelectorAll("img")).toHaveLength(2);
    await allSettled();
    act(() => toggle()!.click());
    act(() => toggle()!.click());
    await settle(20);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();

    await unmount();
    expect(vi.mocked(URL.revokeObjectURL).mock.calls.map(([url]) => url).sort()).toEqual([
      "blob:preview/kept-1.png",
      "blob:preview/kept-2.png",
    ]);
  });
});
