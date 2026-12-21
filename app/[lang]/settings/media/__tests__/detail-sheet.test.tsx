// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { settle, until } from "@/components/block-editor/__tests__/dom";
import { accessibleName, buttonByText, byLabel, card, cardButton, json, menuItem, mount, press, type, unmount } from "./harness";

const nav = vi.hoisted(() => ({ pathname: "/en-sg/settings/media" }));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const { default: MediaPage } = await import("@/app/[lang]/settings/media/media-page");
const { draftChanged, draftFor } = await import("@/app/[lang]/settings/media/library/asset-detail-sheet");
const { describeReplacement } = await import("@/app/[lang]/settings/media/library/replace-dialog");
const { toLibraryAsset } = await import("@/lib/media-assets/library-view");
const { toast } = await import("sonner");

const blogUse = { type: "blog_featured", label: "Sleep guide", ref_id: "post-1", href: "/settings/blogs/post-1" };
const videoUse = { type: "landing_section", label: "Size matters", ref_id: "sec-1", href: "/settings/page-builder" };
const campaignUse = { type: "email_campaign", label: "December fitting", ref_id: "camp-1", href: "/settings/campaigns/camp-1" };
let heroUses: (typeof blogUse)[] = [];
let reimported: Record<string, unknown> = {};

const assets = [
  {
    id: "a1",
    kind: "image",
    name: "Hero shot",
    alt_text: "",
    hosted_url: "https://cdn.test/a1.webp",
    mime_type: "image/webp",
    width: 2400,
    height: 1600,
    byte_size: 312_000,
    tags: ["launch"],
    created_by: "member-1",
    created_at: "2026-11-03T00:00:00Z",
  },
  {
    id: "a2",
    kind: "image",
    name: "Side shot",
    alt_text: null,
    hosted_url: "https://cdn.test/a2.webp",
    tags: [],
    created_at: "2026-11-02T00:00:00Z",
  },
  {
    id: "a3",
    kind: "video",
    name: "Walkthrough",
    hosted_url: null,
    drive_file_id: "v1",
    drive_url: "https://drive.google.com/file/d/v1/view",
    tags: [],
    created_at: "2026-11-01T00:00:00Z",
  },
  {
    id: "a4",
    kind: "image",
    name: "Drive shot",
    hosted_url: "https://cdn.test/a4_1.webp",
    drive_file_id: "d4",
    drive_url: "https://drive.google.com/file/d/d4/view",
    tags: [],
    created_at: "2026-10-01T00:00:00Z",
  },
];

const seeded = () => ({
  assets: { ok: true as const, assets: assets as never[] },
  folders: { ok: true as const, folders: [] },
});

let fetchMock: MockInstance<typeof fetch>;
const calls = (method: string, url: string | RegExp) =>
  fetchMock.mock.calls.filter(
    ([u, i]) => (typeof url === "string" ? String(u) === url : url.test(String(u))) && (i?.method ?? "GET") === method,
  );

beforeEach(() => {
  nav.pathname = "/en-sg/settings/media";
  heroUses = [blogUse];
  reimported = { oldFileKept: false, oldFileKeptReason: null };
  vi.mocked(toast.success).mockClear();
  fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url === "/api/media/usage") return json({ ok: true, usages: {}, byAssetId: { a1: heroUses, a3: [videoUse] } });
    if (url.startsWith("/api/site-settings")) return json({ ok: true, settings: [] });
    if (url === "/api/media-assets/a1/usage") return json({ ok: true, usages: heroUses });
    if (url === "/api/media-assets/a4/reimport" && method === "POST") {
      return json({ ok: true, asset: { ...assets[3], hosted_url: "https://cdn.test/a4_2.webp" }, ...reimported });
    }
    if (url === "/api/media-assets/a3/usage") return json({ ok: true, usages: [videoUse] });
    if (url.endsWith("/usage")) return json({ ok: true, usages: [] });
    if (url === "/api/media-assets/a1" && method === "GET") return json({ ok: true, asset: assets[0], added_by: "Sam Tan" });
    if (url.startsWith("/api/media-assets/") && method === "PATCH") {
      const id = url.split("/").pop();
      const current = assets.find((a) => a.id === id)!;
      return json({ ok: true, asset: { ...current, ...JSON.parse(String(init!.body)) } });
    }
    if (url.startsWith("/api/media-assets/") && method === "DELETE") return json({ ok: true });
    if (url === "/api/media-assets") return json({ ok: true, assets });
    if (url === "/api/media/replace") return json({ ok: true, summary: { blogFeatured: 1 } });
    if (url.startsWith("/api/media/drive/resolve")) {
      return json({ ok: true, file: { id: "d2", name: "Side shot.png", mimeType: "image/png", isFolder: false } });
    }
    if (url === "/api/media/import/drive") return json({ ok: true, existing: true, asset: assets[1] });
    return json({ ok: true });
  });
});

afterEach(async () => {
  await unmount();
  vi.restoreAllMocks();
});

const sheet = () => document.querySelector<HTMLElement>('[data-slot="sheet-content"]');
const sheetTitle = () => sheet()?.querySelector('[data-slot="sheet-title"]')?.textContent ?? null;
const dialogs = () => [...document.querySelectorAll<HTMLElement>('[data-slot="dialog-content"]')];
const dialogWith = (text: string) => dialogs().find((d) => d.textContent?.includes(text)) ?? null;
const field = <T extends HTMLElement = HTMLInputElement>(id: string) => document.getElementById(id) as T | null;

async function openSheet(name: string) {
  act(() => cardButton(name)!.click());
  await until(() => (sheetTitle() === name ? true : null));
  await settle(20);
}

async function openMenu(name: string) {
  press(byLabel(`Actions for ${name}`)!, "Enter");
  await until(() => document.querySelector('[role="menu"]'));
}

async function choose(item: string) {
  const el = await until(() => menuItem(item));
  act(() => el.click());
}

function click(el: HTMLElement | null) {
  expect(el).not.toBeNull();
  act(() => el!.click());
}

describe("unsaved edits", () => {
  it("asks before closing with an edited name; Keep editing leaves the sheet open with the edit", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await openSheet("Hero shot");
    type(field("asset-name")!, "Hero shot 2026");

    press(document.body, "Escape");
    await until(() => dialogWith("Discard changes?"));
    click(buttonByText("Keep editing"));
    await until(() => (dialogWith("Discard changes?") ? null : true));

    expect(sheetTitle()).toBe("Hero shot");
    expect(field("asset-name")!.value).toBe("Hero shot 2026");

    press(document.body, "Escape");
    await until(() => dialogWith("Discard changes?"));
    click(buttonByText("Discard"));
    await until(() => (sheet() ? null : true));
    expect(calls("PATCH", "/api/media-assets/a1")).toHaveLength(0);
  });

  it("closes without asking when nothing changed", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await openSheet("Hero shot");

    press(document.body, "Escape");
    await until(() => (sheet() ? null : true));
    expect(dialogWith("Discard changes?")).toBeNull();
  });

  it("keeps Save disabled until something changed, and treats tag order as no change", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await openSheet("Hero shot");
    const save = buttonByText("Save", sheet()!)!;
    expect(save.disabled).toBe(true);

    type(field("asset-tag-input")!, "summer");
    expect(save.disabled).toBe(false);

    const asset = toLibraryAsset({ ...assets[0], tags: ["launch", "summer"] } as never);
    const draft = draftFor(asset);
    expect(draftChanged({ ...draft, tags: ["summer", "launch"] }, asset)).toBe(false);
    expect(draftChanged({ ...draft, tagInput: " Launch " }, asset)).toBe(false);
    expect(draftChanged({ ...draft, tagInput: "beach" }, asset)).toBe(true);
  });
});

describe("tags", () => {
  it("saves a typed tag when Save is pressed without Enter", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await openSheet("Hero shot");
    type(field("asset-tag-input")!, "Summer ");

    click(buttonByText("Save", sheet()!));
    await until(() => calls("PATCH", "/api/media-assets/a1")[0]);

    const body = JSON.parse(String(calls("PATCH", "/api/media-assets/a1")[0][1]!.body));
    expect(body.tags).toEqual(["launch", "summer"]);
  });

  it("adds a typed tag when the field loses focus", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await openSheet("Hero shot");
    const input = field("asset-tag-input")!;
    type(input, "beach");
    act(() => input.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));

    const tags = [...sheet()!.querySelectorAll('ul[aria-label="Tags"] li')].map((li) => li.firstElementChild!.firstChild!.textContent);
    expect(tags).toEqual(["launch", "beach"]);
    expect(input.value).toBe("");
  });
});

describe("moving between files", () => {
  it("moves to the next and previous file with the arrow keys, but not while typing", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await openSheet("Hero shot");

    press(sheet()!, "ArrowRight");
    await until(() => (sheetTitle() === "Side shot" ? true : null));
    press(sheet()!, "ArrowLeft");
    await until(() => (sheetTitle() === "Hero shot" ? true : null));

    press(field("asset-name")!, "ArrowRight");
    await settle(20);
    expect(sheetTitle()).toBe("Hero shot");
  });

  it("asks before moving away from unsaved edits", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await openSheet("Hero shot");
    type(field("asset-name")!, "Renamed");

    click(byLabel("Next file"));
    await until(() => dialogWith("Discard changes?"));
    expect(sheetTitle()).toBe("Hero shot");
    click(buttonByText("Discard"));
    await until(() => (sheetTitle() === "Side shot" ? true : null));
  });
});

describe("delete", () => {
  it("asks before deleting an unused file, and Cancel sends no request", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await until(() => (card("Side shot") ? true : null));
    await openMenu("Side shot");
    await choose("Delete");

    const confirm = await until(() => dialogWith("permanently"));
    expect(confirm.textContent).toContain("Delete “Side shot” permanently? This can't be undone.");
    expect(calls("DELETE", /\/api\/media-assets\/a2/)).toHaveLength(0);

    click(buttonByText("Cancel", confirm));
    await until(() => (dialogWith("permanently") ? null : true));
    await settle(20);
    expect(calls("DELETE", /\/api\/media-assets\/a2/)).toHaveLength(0);
    expect(card("Side shot")).not.toBeNull();
  });

  it("deletes an unused file once Delete file is pressed", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await until(() => (card("Side shot") ? true : null));
    await openMenu("Side shot");
    await choose("Delete");
    click(buttonByText("Delete file", await until(() => dialogWith("permanently"))));
    await until(() => (card("Side shot") ? null : true));
    expect(calls("DELETE", /\/api\/media-assets\/a2/).map(([u]) => String(u))).toEqual(["/api/media-assets/a2"]);
  });

  it("asks before deleting from the sheet, and Cancel keeps the sheet open", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await openSheet("Side shot");
    click(buttonByText("Delete", sheet()!));

    const confirm = await until(() => dialogWith("permanently"));
    click(buttonByText("Cancel", confirm));
    await until(() => (dialogWith("permanently") ? null : true));
    expect(sheetTitle()).toBe("Side shot");
    expect(calls("DELETE", /\/api\/media-assets\/a2/)).toHaveLength(0);
  });

  it("titles the in-use dialog by kind, says what breaks, and offers Replace first only when there's another of that kind", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await until(() => (card("Hero shot")?.textContent?.includes("1 use") ? true : null));

    await openMenu("Hero shot");
    await choose("Delete");
    const image = await until(() => dialogWith("in use"));
    expect(image.querySelector("h2")?.textContent).toBe("Image in use");
    expect(image.textContent).toContain("1 place will show a missing image");
    expect(buttonByText("Replace first", image)).not.toBeNull();
    click(buttonByText("Cancel", image));
    await until(() => (dialogWith("in use") ? null : true));

    await openMenu("Walkthrough");
    await choose("Delete");
    const video = await until(() => dialogWith("in use"));
    expect(video.querySelector("h2")?.textContent).toBe("Video in use");
    expect(video.textContent).toContain("1 place will show a missing video");
    expect(buttonByText("Replace first", video)).toBeNull();

    click(buttonByText("Delete anyway", video));
    await until(() => (card("Walkthrough") ? null : true));
    expect(calls("DELETE", /\/api\/media-assets\/a3/).map(([u]) => String(u))).toEqual(["/api/media-assets/a3?force=true"]);
  });
});

describe("replace everywhere", () => {
  it("asks before writing, and Cancel sends no request", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await until(() => (card("Hero shot")?.textContent?.includes("1 use") ? true : null));
    await openMenu("Hero shot");
    await choose("Replace everywhere");

    const dialog = await until(() => dialogWith("Replace image everywhere"));
    expect(dialog.querySelector('button[aria-label="Walkthrough"]')).toBeNull();
    click(dialog.querySelector<HTMLButtonElement>('button[aria-label="Side shot"]'));
    expect(dialog.querySelector('[role="status"]')?.textContent).toBe("Replace in 1 place with “Side shot”?");
    expect(calls("POST", "/api/media/replace")).toHaveLength(0);

    click(buttonByText("Cancel", dialog));
    await until(() => (dialogWith("Replace image everywhere") ? null : true));
    await settle(20);
    expect(calls("POST", "/api/media/replace")).toHaveLength(0);
  });

  it("writes once Replace is pressed on the chosen file", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await until(() => (card("Hero shot")?.textContent?.includes("1 use") ? true : null));
    await openMenu("Hero shot");
    await choose("Replace everywhere");
    const again = await until(() => dialogWith("Replace image everywhere"));
    click(again.querySelector<HTMLButtonElement>('button[aria-label="Side shot"]'));
    click(buttonByText("Replace", again));
    await until(() => calls("POST", "/api/media/replace")[0]);
    expect(JSON.parse(String(calls("POST", "/api/media/replace")[0][1]!.body))).toEqual({
      oldUrl: "https://cdn.test/a1.webp",
      newUrl: "https://cdn.test/a2.webp",
      oldAssetId: "a1",
      newAssetId: "a2",
    });
  });

  it("counts only the uses it can move, and says which keep the old file", async () => {
    heroUses = [blogUse, campaignUse];
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await until(() => (card("Hero shot")?.textContent?.includes("2 uses") ? true : null));
    await openMenu("Hero shot");
    await choose("Replace everywhere");

    const dialog = await until(() => dialogWith("Replace image everywhere"));
    expect(dialog.textContent).toContain(
      "Replace doesn't change email campaigns or product slides, so December fitting keeps this image.",
    );
    click(dialog.querySelector<HTMLButtonElement>('button[aria-label="Side shot"]'));
    expect(dialog.querySelector('[role="status"]')?.textContent).toBe("Replace in 1 place with “Side shot”?");
  });

  it("offers nothing to replace when every use is one it can't move", async () => {
    heroUses = [campaignUse];
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await until(() => (card("Hero shot")?.textContent?.includes("1 use") ? true : null));
    await openMenu("Hero shot");
    await choose("Replace everywhere");

    const dialog = await until(() => dialogWith("Replace image everywhere"));
    click(dialog.querySelector<HTMLButtonElement>('button[aria-label="Side shot"]'));
    expect(dialog.querySelector('[role="status"]')?.textContent).toBe("Nothing here can be replaced.");
    expect(buttonByText("Replace", dialog)?.disabled).toBe(true);
  });

  it("counts item images and item overlays in its summary", () => {
    expect(describeReplacement({ items: 2, itemOverlays: 1 })).toBe("Replaced in 2 item images, 1 item overlay");
    expect(describeReplacement({ items: 0, itemOverlays: 0, landingSlots: [] })).toBe("No references found to replace");
  });
});

describe("re-import from Drive", () => {
  it("says in the toast that the old file was kept, and why", async () => {
    reimported = { oldFileKept: true, oldFileKeptReason: "3 past orders show it" };
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await openSheet("Drive shot");

    click(buttonByText("Re-import from Drive", sheet()!));
    await until(() => (vi.mocked(toast.success).mock.calls.length > 0 ? true : null));

    expect(toast.success).toHaveBeenCalledWith("Re-imported from Drive", {
      description: "The old file was kept: 3 past orders show it",
    });
  });

  it("adds no description when the old file was removed", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await openSheet("Drive shot");

    click(buttonByText("Re-import from Drive", sheet()!));
    await until(() => (vi.mocked(toast.success).mock.calls.length > 0 ? true : null));

    expect(vi.mocked(toast.success).mock.calls).toEqual([["Re-imported from Drive", undefined]]);
  });
});

describe("used in", () => {
  it("links each use to where it is, in the current locale", async () => {
    nav.pathname = "/zh-sg/settings/media";
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await openSheet("Hero shot");

    const link = await until(() =>
      [...sheet()!.querySelectorAll<HTMLAnchorElement>("a[href]")].find((a) => a.textContent?.includes("Sleep guide")),
    );
    expect(link.getAttribute("href")).toBe("/zh-sg/settings/blogs/post-1");
  });
});

describe("file facts", () => {
  it("shows who added the file, and asks for no name when nobody is recorded", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await openSheet("Hero shot");
    await until(() => (sheet()!.textContent?.includes("by Sam Tan") ? true : null));
    expect(sheet()!.textContent).toContain("image/webp");
    expect(sheet()!.textContent).toContain("2400×1600");

    press(document.body, "Escape");
    await until(() => (sheet() ? null : true));
    await openSheet("Side shot");
    expect(calls("GET", "/api/media-assets/a2")).toHaveLength(0);
  });
});

describe("accessible names", () => {
  it("names every button and link in the sheet", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await openSheet("Hero shot");

    const controls = [...sheet()!.querySelectorAll("button, a[href]")];
    expect(controls.length).toBeGreaterThan(5);
    for (const el of controls) expect(accessibleName(el), el.outerHTML.slice(0, 160)).not.toBe("");

    const names = controls.map(accessibleName);
    for (const name of ["Copy URL", "Download", "Previous file", "Next file", "Close", "Remove tag launch", "Delete"]) {
      expect(names, name).toContain(name);
    }
  });

  it("names the menu trigger and every menu item, and Open opens the sheet", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await until(() => (card("Walkthrough")?.textContent?.includes("1 use") ? true : null));
    await openMenu("Walkthrough");

    const items = [...document.querySelectorAll('[role="menuitem"]')].map(accessibleName);
    expect(items).toEqual(["Open", "Copy URL", "Open in Drive", "Replace everywhere", "Delete"]);

    await choose("Open");
    await until(() => (sheetTitle() === "Walkthrough" ? true : null));
  });

  it("offers Download for a hosted image and no Replace everywhere when unused", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    await openMenu("Side shot");
    const items = [...document.querySelectorAll('[role="menuitem"]')].map(accessibleName);
    expect(items).toEqual(["Open", "Download", "Copy URL", "Delete"]);
  });
});

describe("paste a Drive link", () => {
  it("opens the file's details when it's already in the library", async () => {
    await mount(<MediaPage initialData={seeded()} canEdit />);
    press(buttonByText("Add media")!, "Enter");
    await choose("Paste a Drive link");

    const input = await until(() => field<HTMLInputElement>("drive-link"));
    type(input, "https://drive.google.com/file/d/d2/view");
    act(() => input.form!.requestSubmit());
    const dialog = await until(() => dialogWith("Paste a Drive link"));
    await until(() => (dialog.textContent?.includes("Side shot.png") ? true : null));
    click(buttonByText("Import", dialog));

    await until(() => (sheetTitle() === "Side shot" ? true : null));
  });
});
