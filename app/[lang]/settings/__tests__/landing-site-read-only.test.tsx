// @vitest-environment jsdom
import { click, settle } from "@/components/block-editor/__tests__/dom";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ pathname: "/en-sg/settings/forms", push: vi.fn() }));

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useParams: () => ({ lang: "en-sg", id: "b1" }),
  useRouter: () => ({ push: nav.push, replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/dynamic", () => ({
  default: () =>
    function MarkdownEditor(props: { value?: string; preview?: string; hideToolbar?: boolean }) {
      return (
        <div data-md-editor="" data-preview={props.preview} data-toolbar={props.hideToolbar ? "hidden" : "shown"}>
          {props.value}
        </div>
      );
    },
}));
vi.mock("@/components/ui/image-picker", () => ({
  ImagePicker: ({ children }: { children?: ReactNode }) => <span data-image-picker="">{children ?? "Pick"}</span>,
}));

const { default: FormsPage } = await import("../forms/forms-client");
const { default: BlogsPage } = await import("../blogs/blogs-client");
const { default: BlogEditorPage } = await import("../blogs/[id]/blog-editor-client");
const { default: PartnersPage } = await import("../partners/partners-client");

let fetchMock: ReturnType<typeof vi.fn>;
let root: Root | null = null;
beforeEach(() => {
  fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  await settle();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

async function mount(node: ReactNode, pathname: string) {
  nav.pathname = pathname;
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
const buttonTexts = () => [...document.querySelectorAll("button")].map((b) => b.textContent?.trim() ?? "");
const labelled = (prefix: string) => [...document.querySelectorAll(`[aria-label^="${prefix}"]`)];
const enabledFields = () =>
  [...document.querySelectorAll<HTMLElement>("input, textarea, select, [role='switch']")].filter(
    (el) => !el.matches(":disabled") && (el as HTMLInputElement).type !== "hidden",
  );
const tab = async (name: string) => {
  const t = [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((el) => el.textContent === name)!;
  await act(async () => {
    t.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
  });
  await settle();
};

const catalog = {
  options: [
    { id: "friend", labels: { "en-US": "A friend", "zh-CN": "朋友" }, active: true },
    { id: "other", labels: { "en-US": "Other", "zh-CN": "其他" }, active: true, system: true },
  ],
};

describe("Forms with forms and not forms-edit", () => {
  it("lists the options read-only: no Add, Save, reorder, archive or delete, and the labels can't be typed in", async () => {
    await mount(<FormsPage initialData={{ ok: true, catalog: catalog as never }} canEdit={false} />, "/en-sg/settings/forms");
    expect(document.body.textContent).toContain("A friend");
    for (const label of ["Add", "Save labels"]) expect(buttonTexts(), label).not.toContain(label);
    for (const prefix of ["Drag ", "Move up", "Move down", "Archive", "Delete", "Actions for"]) {
      expect(labelled(prefix), prefix).toEqual([]);
    }
    await click([...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.includes("A friend"))!);
    expect(document.querySelector('input[value="A friend"]')).not.toBeNull();
    expect(enabledFields()).toEqual([]);
    expect(writes()).toEqual([]);
  });

  it("with forms-edit it offers Add, Save labels and the row actions", async () => {
    await mount(<FormsPage initialData={{ ok: true, catalog: catalog as never }} canEdit />, "/en-sg/settings/forms");
    expect(buttonTexts()).toEqual(expect.arrayContaining(["Add", "Save labels"]));
    expect(labelled("Drag A friend")).toHaveLength(1);
  });
});

const post = {
  id: "b1",
  slug: "first",
  status: "published",
  content: { "en-US": { title: "First post" } },
  image_url: null,
  author: "Mpillow",
  published_at: null,
  created_at: "2026-10-01T00:00:00Z",
};

describe("Blogs with blogs and not blogs-edit", () => {
  it("the list has no New post, publish or delete, and each post opens to view", async () => {
    await mount(<BlogsPage initialData={{ ok: true, rows: [post] as never }} canEdit={false} />, "/en-sg/settings/blogs");
    expect(document.body.textContent).toContain("First post");
    expect(document.body.textContent).not.toContain("New post");
    expect(labelled("View First post")).not.toEqual([]);
    expect(labelled("Edit First post")).toEqual([]);
    expect(labelled("Actions for")).toEqual([]);
    expect(buttonTexts().filter(Boolean)).toEqual([]);
  });

  it("a post shows its content with every field disabled and no Save or Save and publish", async () => {
    await mount(
      <BlogEditorPage canUpload
        initialData={{ ok: true, row: { ...post, labels: ["sleep"], content: { "en-US": { title: "First post", body: "Hello" } } } }}
        canEdit={false}
      />,
      "/en-sg/settings/blogs/b1",
    );
    expect(document.querySelector("h1")?.textContent).toBe("Blog post");
    expect(document.querySelector('input[value="First post"]')).not.toBeNull();
    expect(enabledFields()).toEqual([]);
    for (const label of ["Save", "Save and publish", "Auto-generate from title"]) expect(buttonTexts(), label).not.toContain(label);
    expect(document.querySelector("[data-image-picker]")).toBeNull();
    const editor = document.querySelector<HTMLElement>("[data-md-editor]")!;
    expect([editor.dataset.preview, editor.dataset.toolbar, editor.textContent]).toEqual(["preview", "hidden", "Hello"]);
    expect(writes()).toEqual([]);
  });

  it("with blogs-edit the post has Save, Save and publish and the image picker", async () => {
    await mount(<BlogEditorPage canUpload initialData={{ ok: true, row: post }} canEdit />, "/en-sg/settings/blogs/b1");
    expect(buttonTexts()).toEqual(expect.arrayContaining(["Save", "Save and publish"]));
    expect(document.querySelector("[data-image-picker]")).not.toBeNull();
    expect(document.querySelector<HTMLElement>("[data-md-editor]")!.dataset.preview).toBe("edit");
  });
});

const partner = (id: string, name: string, fields: Record<string, unknown> = {}) => ({
  id,
  name,
  type: "partner",
  visible: true,
  parent_id: null,
  branch_name: null,
  logo_url: null,
  address: "1 Orchard Road",
  postal_code: "238801",
  description: null,
  ...fields,
});
const partnersData = {
  page: { ok: true as const, row: { content: { "en-US": { title: "Work with us", body: "Join" } }, agreement_md: "# Terms" } },
  partners: { ok: true as const, partners: [partner("p1", "Clinic One"), partner("p2", "Clinic Two", { visible: false })] },
};

describe("Partners with partners and not partners-edit", () => {
  it("the locations list has no Add, reorder, hide, edit or delete, and says which are hidden", async () => {
    await mount(<PartnersPage canUpload initialData={partnersData as never} canEdit={false} />, "/en-sg/settings/partners");
    expect(document.body.textContent).toContain("Clinic One");
    expect(buttonTexts()).not.toContain("Add location");
    for (const prefix of ["Drag ", "Edit ", "Delete ", "Actions for"]) expect(labelled(prefix), prefix).toEqual([]);
    expect([...document.querySelectorAll("[title='Hide'], [title='Show']")]).toEqual([]);
    expect(document.body.textContent).toContain("Hidden");
    expect(writes()).toEqual([]);
  });

  it("Work With Us and the Agreement are read-only, with no Save and no image picker", async () => {
    await mount(<PartnersPage canUpload initialData={partnersData as never} canEdit={false} />, "/en-sg/settings/partners");
    await tab("Work With Us");
    expect(document.querySelector('input[value="Work with us"]')).not.toBeNull();
    expect(enabledFields()).toEqual([]);
    expect(buttonTexts()).not.toContain("Save Work With Us");
    expect(document.querySelector("[data-image-picker]")).toBeNull();
    expect(document.querySelector<HTMLElement>("[data-md-editor]")!.dataset.preview).toBe("preview");
    await tab("Agreement");
    expect(buttonTexts()).not.toContain("Save agreement");
    const agreement = [...document.querySelectorAll<HTMLElement>("[data-md-editor]")].find((el) => el.textContent === "# Terms")!;
    expect([agreement.dataset.preview, agreement.dataset.toolbar]).toEqual(["preview", "hidden"]);
  });

  it("with partners-edit it offers Add location, row actions and the Save buttons", async () => {
    await mount(<PartnersPage canUpload initialData={partnersData as never} canEdit />, "/en-sg/settings/partners");
    expect(buttonTexts()).toContain("Add location");
    expect(labelled("Edit Clinic One")).toHaveLength(1);
    await tab("Work With Us");
    expect(buttonTexts()).toContain("Save Work With Us");
  });
});
