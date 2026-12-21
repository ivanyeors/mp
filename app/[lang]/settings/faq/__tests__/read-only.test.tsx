// @vitest-environment jsdom
import { byLabel, click, settle } from "@/components/block-editor/__tests__/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FaqInitialData } from "../faq-client";

vi.mock("next/navigation", () => ({ usePathname: () => "/en-sg/settings/faq" }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/page-faq", async () => ({
  ...(await import("@/lib/page-faq/preview-path")),
  ...(await import("@/lib/page-faq/surface-key")),
}));

const { default: SettingsFaqPage } = await import("../faq-client");

const initialData: FaqInitialData = {
  categories: {
    ok: true,
    rows: [{ id: "c1", key: "shipping", labels: { "en-US": "Shipping", "zh-CN": "运送" }, position: 0, visible: true }],
  },
  items: {
    ok: true,
    rows: [
      {
        id: "i1",
        category_id: "c1",
        slug: "how-long",
        content: { "en-US": { question: "How long?", answer: "Three days." }, "zh-CN": { question: "多久?", answer: "三天。" } },
        position: 0,
        visible: true,
      },
    ],
  },
};
const pageQuestion = {
  id: "q1",
  set_id: "set-home",
  slug: "wash",
  content: { "en-US": { question: "Can I wash it?", answer: "By hand." }, "zh-CN": { question: "可以洗吗?", answer: "手洗。" } },
  position: 0,
  visible: true,
};

let fetchMock: ReturnType<typeof vi.fn>;
let root: Root | null = null;
beforeEach(() => {
  fetchMock = vi.fn(async (url: string) => ({
    ok: true,
    json: async () =>
      url.startsWith("/api/page-faq/sets?surface_key=")
        ? { set: { id: "set-home", surface_key: "home", titles: {}, visible: true, items: [pageQuestion] } }
        : { ok: true },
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

async function mount(canEdit: boolean) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(<SettingsFaqPage initialData={initialData} products={[]} canEdit={canEdit} />));
  await settle();
}

const calls = () => fetchMock.mock.calls.map(([url, init]) => `${(init as RequestInit | undefined)?.method ?? "GET"} ${url}`);
const writes = () => calls().filter((c) => !c.startsWith("GET "));
const buttonTexts = () => [...document.querySelectorAll("button")].map((b) => b.textContent?.trim() ?? "");
const enabledFields = () =>
  [...document.querySelectorAll<HTMLElement>("input, textarea")].filter((el) => !el.matches(":disabled"));
async function expand(text: string) {
  const trigger = [...document.querySelectorAll<HTMLButtonElement>("button[aria-expanded]")].find((b) => b.textContent?.includes(text));
  await click(trigger!);
}
async function pageFaqsTab() {
  const tab = [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.textContent === "Page FAQs")!;
  await act(async () => {
    tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
  });
  await settle();
}

describe("FAQ with faq and not faq-edit", () => {
  it("shows the categories and questions with nothing to add, hide, reorder or delete", async () => {
    await mount(false);
    expect(document.body.textContent).toContain("Shipping");
    expect(document.body.textContent).toContain("How long?");
    for (const label of ["Add category", "Add question"]) expect(buttonTexts(), label).not.toContain(label);
    for (const label of ["Hide category", "Delete category", "Drag to reorder", "Hide question", "Delete question"]) {
      expect(byLabel(label), label).toBeNull();
    }
    expect(document.querySelector('[role="img"][aria-label="Shown"]')).not.toBeNull();
  });

  it("an opened category and question are read-only, with no Save", async () => {
    await mount(false);
    await expand("Shipping");
    await expand("How long?");
    expect(document.body.textContent).toContain("Three days.");
    expect(enabledFields()).toEqual([]);
    expect(buttonTexts()).not.toContain("Save category");
    expect(buttonTexts()).not.toContain("Save question");
    expect(writes()).toEqual([]);
  });

  it("Page FAQs reads the set without creating it, and its questions are read-only", async () => {
    await mount(false);
    await pageFaqsTab();
    expect(calls()).toEqual(["GET /api/page-faq/sets?surface_key=home"]);
    expect(buttonTexts()).not.toContain("Add question");
    for (const label of ["Move up", "Move down", "Hide question", "Delete question", "Question actions"]) {
      expect(byLabel(label), label).toBeNull();
    }
    await expand("Can I wash it?");
    expect(document.body.textContent).toContain("By hand.");
    expect(enabledFields()).toEqual([]);
    expect(buttonTexts()).not.toContain("Save question");
    expect(writes()).toEqual([]);
  });
});

describe("FAQ with faq-edit", () => {
  it("offers Add category, Save category and the Page FAQs editor, which makes sure the set exists", async () => {
    await mount(true);
    expect(buttonTexts()).toContain("Add category");
    await expand("Shipping");
    expect(byLabel("Save category") ?? buttonTexts().includes("Save category")).toBeTruthy();
    await pageFaqsTab();
    expect(calls()).toContain("POST /api/page-faq/sets");
    expect(buttonTexts()).toContain("Add question");
  });
});
