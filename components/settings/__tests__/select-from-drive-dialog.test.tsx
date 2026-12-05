// @vitest-environment jsdom
import { byLabel, click, settle } from "@/components/block-editor/__tests__/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { toast } = await import("sonner");
const { SelectFromDriveDialog } = await import("../select-from-drive-dialog");

const file = (id: string, name: string, isFolder = false) => ({
  id,
  name,
  mimeType: isFolder ? "application/vnd.google-apps.folder" : "image/png",
  thumbnailLink: null,
  size: null,
  webViewLink: null,
  isFolder,
});

const listing: Record<string, { items: ReturnType<typeof file>[]; nextPageToken?: string }> = {
  "folderId=d1": { items: [file("photos", "Photos", true), file("a", "a.png")], nextPageToken: "p2" },
  "folderId=d1&pageToken=p2": { items: [file("b", "b.png")] },
  "folderId=photos": { items: [file("c", "c.png")] },
};

let held: { url: string; release: () => void }[];
let hold: (url: string) => boolean;

beforeEach(() => {
  held = [];
  hold = () => false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (hold(url)) await new Promise<void>((release) => held.push({ url, release }));
      const qs = url.split("?")[1];
      const body = !qs
        ? { ok: true, drives: [{ id: "d1", name: "Team drive" }, { id: "d2", name: "Archive" }] }
        : { ok: true, ...listing[qs.replace("driveId=d1&", "")] };
      return { ok: true, json: async () => body };
    }),
  );
});

let root: Root | null = null;
const render = async (open: boolean) => {
  await act(async () =>
    root!.render(<SelectFromDriveDialog open={open} onOpenChange={() => {}} onImported={() => {}} />),
  );
  await settle();
};
beforeEach(() => {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  await settle();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const names = () => [...document.querySelectorAll("[title]")].map((el) => el.getAttribute("title"));
const release = async (part: string) => {
  await act(async () => held.find((h) => h.url.includes(part))!.release());
  await settle();
};

describe("Select from Drive", () => {
  it("keeps a folder's next page out of the subfolder opened while it loads", async () => {
    await render(true);
    await click(byLabel("Team drive")!);
    expect(names()).toEqual(["Photos", "a.png"]);

    hold = (url) => url.includes("pageToken=p2");
    await click(byLabel("Load more")!);
    await click(document.querySelector<HTMLElement>("[role='button'][tabindex='0']")!);
    expect(names()).toEqual(["c.png"]);

    await release("pageToken=p2");
    expect(names()).toEqual(["c.png"]);
    expect(byLabel("Load more")).toBeNull();
  });

  it("lists the Shared Drives after a reopen while a folder was still loading", async () => {
    await render(true);
    hold = (url) => url.includes("folderId=d1");
    await click(byLabel("Team drive")!);
    await render(false);
    hold = () => false;
    await render(true);
    expect(byLabel("Archive")).not.toBeNull();

    await release("folderId=d1");
    expect(byLabel("Team drive")).not.toBeNull();
    expect(byLabel("Archive")).not.toBeNull();
    expect(document.body.textContent).not.toContain("No Shared Drives visible");
  });
});

describe("importing from Drive into the folder being viewed", () => {
  type Call = { url: string; method: string; body: unknown };
  let calls: Call[];
  let importAnswer: (fileId: string) => { status: number; body: unknown };
  const asset = (id: string, extra: Record<string, unknown> = {}) => ({ id, name: `${id}.webp`, created_at: "2026-12-05T00:00:00Z", folder_id: null, ...extra });

  beforeEach(() => {
    calls = [];
    vi.mocked(toast.error).mockClear();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const method = init?.method ?? "GET";
        const body = init?.body ? JSON.parse(String(init.body)) : null;
        calls.push({ url, method, body });
        let status = 200;
        let reply: unknown;
        if (url === "/api/media/import/drive") ({ status, body: reply } = importAnswer(body.fileId));
        else if (method === "PATCH") reply = { ok: true, asset: asset(url.split("/").pop()!, body) };
        else if (!url.includes("?")) reply = { ok: true, drives: [{ id: "d1", name: "Team drive" }] };
        else reply = { ok: true, items: [file("a", "a.png"), file("b", "b.png")] };
        return { ok: status < 400, status, json: async () => reply };
      }),
    );
  });

  const openWith = async (folderId: string | null, onImported = vi.fn(), onOpenChange = vi.fn()) => {
    await act(async () =>
      root!.render(<SelectFromDriveDialog open onOpenChange={onOpenChange} onImported={onImported} folderId={folderId} />),
    );
    await settle();
    await click(byLabel("Team drive")!);
    await click(byLabel("Select a.png")!);
    await click(byLabel("Select b.png")!);
    const importButton = [...document.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Import"))!;
    await click(importButton);
    await settle(20);
    return { onImported, onOpenChange };
  };

  it("moves each newly imported file into the folder, leaving a file already in the library where it is", async () => {
    importAnswer = (id) =>
      id === "a" ? { status: 200, body: { ok: true, asset: asset("new-a") } } : { status: 200, body: { ok: true, asset: asset("old-b", { folder_id: "f-other" }), existing: true } };
    const { onImported, onOpenChange } = await openWith("f-campaign");

    expect(calls.filter((c) => c.method === "PATCH")).toEqual([
      { url: "/api/media-assets/new-a", method: "PATCH", body: { folder_id: "f-campaign" } },
    ]);
    expect(onImported).toHaveBeenCalledWith([
      expect.objectContaining({ id: "new-a", folder_id: "f-campaign" }),
      expect.objectContaining({ id: "old-b", folder_id: "f-other" }),
    ]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(toast.success).toHaveBeenCalledWith("1 imported · 1 already in library");
  });

  it("moves nothing when no folder is being viewed", async () => {
    importAnswer = (id) => ({ status: 200, body: { ok: true, asset: asset(`new-${id}`) } });
    await openWith(null);
    expect(calls.filter((c) => c.method === "PATCH")).toEqual([]);
  });

  it("keeps the dialog open and lists each error inside it when every file fails", async () => {
    importAnswer = (id) => ({ status: 400, body: { error: id === "a" ? "File is too large to import" : "Drive refused the download" } });
    const { onImported, onOpenChange } = await openWith("f-campaign");

    const alert = document.querySelector('[role="dialog"] [role="alert"]');
    expect(alert?.textContent).toContain("None of the 2 files were imported");
    expect(alert?.textContent).toContain("a.png: File is too large to import");
    expect(alert?.textContent).toContain("b.png: Drive refused the download");
    expect(onImported).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(toast.error).not.toHaveBeenCalled();
    expect(calls.filter((c) => c.method === "PATCH")).toEqual([]);
  });
});
