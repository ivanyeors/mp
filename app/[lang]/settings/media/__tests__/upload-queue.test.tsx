// @vitest-environment jsdom
import { createHash } from "node:crypto";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { toast } from "sonner";
import { until } from "@/components/block-editor/__tests__/dom";
import { buttonByText, cards, json, menuItem, mount, press, unmount } from "./harness";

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

function fire(target: Element, type: string, payload: Record<string, unknown>) {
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

const allSettled = () => until(() => (rows().length > 0 && rows().every((li) => li.dataset.status !== "hashing" && li.dataset.status !== "uploading") ? true : null));

describe("adding many files to the library", () => {
  it("shows a drop target naming where files go, then queues the images and says how many weren't", async () => {
    await mount(<MediaPage initialData={seeded} />);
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
    await mount(<MediaPage initialData={seeded} />);
    fire(zone(), "dragenter", { dataTransfer: { types: ["text/plain"], files: [] } });
    expect(document.querySelector('[data-slot="upload-drop-target"]')).toBeNull();
  });

  it("sends the folder being viewed and the original file's SHA-256, and none for Unfiled", async () => {
    await mount(<MediaPage initialData={seeded} />);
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
    await mount(<MediaPage initialData={seeded} />);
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
    await mount(<MediaPage initialData={seeded} />);
    expect(visibleNames()).toEqual(["Hero.webp", "Side sleep"]);
    await drop([image("fresh.png")]);
    await allSettled();
    expect(visibleNames()).toEqual(["fresh.png", "Hero.webp", "Side sleep"]);
    expect(fetchMock.mock.calls.filter(([u]) => String(u).startsWith("/api/media-assets"))).toHaveLength(0);
  });

  it("queues images pasted while the library has focus, but not into a text field", async () => {
    await mount(<MediaPage initialData={seeded} />);
    const search = document.querySelector<HTMLInputElement>('input[aria-label="Search media"]')!;
    fire(search, "paste", { clipboardData: { files: [image("into-search.png")] } });
    expect(panel()).toBeNull();

    const pasted = fire(zone(), "paste", { clipboardData: { files: [image("pasted.png")] } });
    expect(pasted.defaultPrevented).toBe(true);
    expect(rows().map((li) => li.querySelector("p")?.textContent)).toEqual(["pasted.png"]);
    await allSettled();
  });

  it("stops on a file already in the library: Upload anyway re-sends with allow_duplicate=1", async () => {
    answer = (form, call) =>
      call === 1
        ? { status: 409, body: { error: 'This file is already in the Media Library as "Hero.webp".', duplicate: HERO } }
        : uploaded(form);
    await mount(<MediaPage initialData={seeded} />);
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
    await mount(<MediaPage initialData={seeded} />);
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
    await mount(<MediaPage initialData={seeded} />);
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
});
