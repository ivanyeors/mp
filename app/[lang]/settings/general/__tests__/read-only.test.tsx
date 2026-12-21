// @vitest-environment jsdom
import { click, settle } from "@/components/block-editor/__tests__/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHAT_AI_DEFAULTS } from "@/lib/ai/chat-settings";
import { AI_WRITING_DEFAULTS } from "@/lib/ai/writing-settings";

vi.mock("next/navigation", () => ({ usePathname: () => "/en-sg/settings/general" }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { default: GeneralSettingsPage } = await import("../general-client");

const CONFIG = {
  id: "00000000-0000-4000-8000-00000000c001",
  name: "Easyship",
  slug: "easyship",
  base_url: "https://api.example.test",
  api_key: "",
  api_key_set: true,
  config: { region: "sg" },
  is_active: true,
  created_at: "2026-10-01T00:00:00Z",
};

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

async function mount(canEdit: boolean) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <GeneralSettingsPage
        canEdit={canEdit}
        initialData={[CONFIG]}
        claudeCredentials="saved"
        aiWriting={{ settings: AI_WRITING_DEFAULTS, usage: null }}
        chatAi={{ settings: CHAT_AI_DEFAULTS }}
      />,
    ),
  );
  await settle();
  for (const label of ["Toggle AI writing", "Toggle website chat AI"]) {
    await click(document.querySelector<HTMLElement>(`[aria-label="${label}"]`)!);
  }
  await click(document.querySelector<HTMLElement>(`[aria-label$=" Easyship"]`)!);
  await settle();
}

const buttonTexts = () => [...document.querySelectorAll("button")].map((b) => b.textContent?.trim() ?? "");
const saves = () => buttonTexts().filter((t) => /^(Save|Create|Delete|Add API config|Remove)/.test(t));
const enabledFields = () =>
  [...document.querySelectorAll<HTMLElement>("input, textarea, select, [role='switch'], [role='slider'], [role='combobox'], [aria-haspopup]")]
    .filter((el) => !el.getAttribute("aria-label")?.startsWith("About "))
    .filter((el) => !el.matches(":disabled") && el.getAttribute("aria-disabled") !== "true" && !el.hasAttribute("data-disabled"))
    .map((el) => el.id || el.getAttribute("aria-label") || el.outerHTML.slice(0, 80));

describe("General without api-configs-edit", () => {
  it("shows the configs, the Claude key status, AI writing and website chat AI with no Save anywhere", async () => {
    await mount(false);
    expect(document.querySelector("[role='dialog']")?.textContent).toContain("How this API integration is set up.");
    expect(document.querySelector<HTMLInputElement>("#ai-writing-limit-day")).not.toBeNull();
    expect(document.body.textContent).toContain("Claude API key");
    expect(saves()).toEqual([]);
    expect(buttonTexts()).toContain("Close");
    expect(document.querySelector<HTMLInputElement>("#cfg-key")?.placeholder).toBe("Saved");
  });

  it("every field is disabled", async () => {
    await mount(false);
    expect(enabledFields()).toEqual([]);
  });

  it("sends nothing when a switch is pressed", async () => {
    await mount(false);
    for (const s of document.querySelectorAll<HTMLElement>("[role='switch']")) await click(s);
    expect(fetchMock.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method)).toEqual([]);
  });
});

describe("General with api-configs-edit", () => {
  it("offers Add, Save, Delete and live fields", async () => {
    await mount(true);
    expect(saves()).toEqual(
      expect.arrayContaining(["Add API config", "Save changes", "Delete", "Save AI writing", "Save website chat AI", "Save key", "Remove the saved key"]),
    );
    expect(enabledFields().length).toBeGreaterThan(5);
    expect(document.querySelector<HTMLInputElement>("#cfg-key")?.placeholder).toBe("Saved. Leave blank to keep it");
  });
});
