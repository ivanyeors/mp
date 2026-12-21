// @vitest-environment jsdom
import { click, settle, until } from "@/components/block-editor/__tests__/dom";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { slideInSectionViews } from "@/lib/slide-in-pages/sections";
import type { LandingSection } from "@/lib/types/landing-sections";

vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg/settings/page-builder",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/settings/page-builder/preview-frame", () => ({ PreviewFrame: () => null }));
vi.mock("@/components/ui/image-picker", () => ({
  ImagePicker: ({ children }: { children?: ReactNode }) => <span data-image-picker="">{children}</span>,
}));

const { default: PageBuilderPage } = await import("../page-builder-client");
const { default: SlideInBuilder } = await import("../slide-in-builder-client");

const section = (id: string, slug: string, section_type: string, fields: Partial<LandingSection> = {}): LandingSection =>
  ({
    id,
    slug,
    section_type,
    position: 0,
    visible: true,
    content: {},
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    ...fields,
  }) as LandingSection;

const SECTIONS = [
  section("s1", "hero", "hero", { content: { titlePrefix: "Sleep better" } }),
  section("s2", "text-image", "custom_text_image", { position: 1, visible: false }),
];
const PENDING = { total: 2, content: 1, position: 0, visibility: 1, removal: 0, slugs: ["hero", "text-image"] };
const SNAPSHOT = {
  id: "snap-1",
  published_at: "2026-12-01T00:00:00Z",
  published_by: "owner@x.test",
  sectionCount: 2,
  diff: { added: [], removed: [], changed: [], moved: [], missing: [] },
};

let fetchMock: ReturnType<typeof vi.fn>;
let root: Root | null = null;
beforeEach(() => {
  fetchMock = vi.fn(async (url: string) => ({
    ok: true,
    status: 200,
    json: async () => (String(url).endsWith("/history") ? { snapshots: [SNAPSHOT] } : { ok: true }),
  }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  await settle();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

async function mount(node: ReactNode) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(node));
  await settle();
}

const writes = () =>
  fetchMock.mock.calls
    .filter(([, init]) => (init as RequestInit | undefined)?.method && (init as RequestInit).method !== "GET")
    .map(([url, init]) => `${(init as RequestInit).method} ${url}`);
const buttonTexts = (scope: ParentNode = document) => [...scope.querySelectorAll("button")].map((b) => b.textContent?.trim() ?? "");
const labelled = (pattern: RegExp) =>
  [...document.querySelectorAll("[aria-label]")].map((el) => el.getAttribute("aria-label")!).filter((l) => pattern.test(l));
const inspector = () => document.querySelector("[data-page-builder-shell] > aside:last-child") as HTMLElement;
const enabledFields = (scope: ParentNode) =>
  [...scope.querySelectorAll<HTMLElement>("input, textarea, select, [role='switch'], [contenteditable='true']")].filter(
    (el) => !el.matches(":disabled") && el.getAttribute("contenteditable") !== "true",
  );
const openRow = async (slug: string, name: RegExp) => {
  const row = document.querySelector<HTMLElement>(`[data-section-row="${slug}"]`)!;
  await click([...row.querySelectorAll<HTMLButtonElement>("button")].find((b) => name.test(b.textContent ?? ""))!);
  await settle();
};

describe("Page Builder with page-builder and not page-builder-edit", () => {
  it("shows the draft state and sections with no publish, discard, add, reorder, hide or remove", async () => {
    await mount(<PageBuilderPage canUpload initialData={{ ok: true, sections: SECTIONS, pending: PENDING }} canEdit={false} />);
    expect(document.querySelector("[data-page-builder-draft-state]")?.textContent).toBe("Draft · 2 changes");
    for (const label of ["Publish", "Discard", "Add section"]) expect(buttonTexts(), label).not.toContain(label);
    expect(labelled(/^(Drag |Move |Hide |Show |Remove |More actions for )/)).toEqual([]);
    expect(document.querySelector('[data-section-row="text-image"]')?.textContent).toContain("Hidden");
  });

  it("an opened section shows its content read-only with only Close", async () => {
    await mount(<PageBuilderPage canUpload initialData={{ ok: true, sections: SECTIONS, pending: PENDING }} canEdit={false} />);
    await openRow("hero", /^Hero/);
    const panel = inspector();
    expect(panel.querySelector('input[value="Sleep better"]')).not.toBeNull();
    expect(enabledFields(panel)).toEqual([]);
    expect(panel.querySelector("[contenteditable='true']")).toBeNull();
    for (const label of ["Save", "Saved", "Reset to default", "Remove section"]) expect(buttonTexts(panel), label).not.toContain(label);
    expect(buttonTexts(panel)).toContain("Close");
    expect(writes()).toEqual([]);
  });

  it("History lists the published versions with no Restore", async () => {
    await mount(<PageBuilderPage canUpload initialData={{ ok: true, sections: SECTIONS, pending: PENDING }} canEdit={false} />);
    await click([...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === "History")!);
    const row = await until(() => document.querySelector<HTMLElement>("[data-snapshot-row]"));
    expect(row.textContent).toContain("owner@x.test");
    expect(buttonTexts(row)).not.toContain("Restore");
    expect(writes()).toEqual([]);
  });

  it("a sub page is read-only the same way", async () => {
    const sections = slideInSectionViews("size-matters", [], "draft");
    await mount(<SlideInBuilder canUpload page="size-matters" initialData={{ sections, pending: PENDING }} canEdit={false} />);
    for (const label of ["Publish", "Discard"]) expect(buttonTexts(), label).not.toContain(label);
    expect(labelled(/^(Drag |Move |Hide |Show )/)).toEqual([]);
    const first = sections.find((s) => !s.header)!;
    const row = document.querySelector<HTMLElement>(`[data-section-row="${first.slug}"]`)!;
    await click(row.querySelector<HTMLButtonElement>("button")!);
    await settle();
    const panel = inspector();
    expect(panel.querySelector("[data-slide-in-editor]")).not.toBeNull();
    expect(panel.querySelectorAll("input, textarea").length).toBeGreaterThan(0);
    expect(enabledFields(panel)).toEqual([]);
    for (const label of ["Save", "Saved", "Reset to default"]) expect(buttonTexts(panel), label).not.toContain(label);
    expect(buttonTexts(panel)).toContain("Close");
    expect(writes()).toEqual([]);
  });
});

describe("Page Builder with page-builder-edit", () => {
  it("offers Publish, Discard, Add section, the row controls and Save", async () => {
    await mount(<PageBuilderPage canUpload initialData={{ ok: true, sections: SECTIONS, pending: PENDING }} canEdit />);
    expect(buttonTexts()).toEqual(expect.arrayContaining(["Publish", "Discard", "Add section"]));
    expect(labelled(/^Drag Hero to reorder$/)).toHaveLength(1);
    expect(labelled(/^Remove Text Image$/)).toHaveLength(1);
    await openRow("hero", /^Hero/);
    expect(buttonTexts(inspector())).toEqual(expect.arrayContaining(["Saved", "Reset to default"]));
  });
});
