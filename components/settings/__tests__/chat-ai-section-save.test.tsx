// @vitest-environment jsdom
import { byLabel, click, settle, typeField } from "@/components/block-editor/__tests__/dom";
import { StrictMode, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHAT_AI_DEFAULTS, type ChatAiSettings } from "@/lib/ai/chat-settings";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { ChatAiSection } = await import("../chat-ai-section");

const stored: ChatAiSettings = { ...CHAT_AI_DEFAULTS, enabled: true, sharePercent: 10, testEmails: ["old@example.com"] };

let fetchMock: ReturnType<typeof vi.fn>;
const answer = (status: number, body: unknown) => fetchMock.mockResolvedValue({ ok: status < 400, status, json: async () => body });
const sent = (i: number) => JSON.parse(fetchMock.mock.calls[i][1].body as string) as ChatAiSettings;

let root: Root | null = null;
let host: HTMLElement;
const mount = async () => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(<StrictMode><ChatAiSection configured initial={{ settings: stored }} /></StrictMode>));
  await settle();
  await click(byLabel("Toggle website chat AI")!);
};
const emails = () => host.querySelector<HTMLTextAreaElement>("#chat-ai-test-emails")!;
const share = () => host.querySelector<HTMLElement>('[role="slider"]')!;
const press = (el: HTMLElement, key: string) => el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
const saveButton = () => [...host.querySelectorAll("button")].find((b) => b.textContent === "Save website chat AI")!;
const edit = async () => {
  await act(async () => typeField(emails(), "New@example.com\nsecond@example.com"));
  for (let i = 0; i < 6; i++) await act(async () => press(share(), "ArrowRight"));
};

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  toast.success.mockReset();
  toast.error.mockReset();
});
afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  await settle();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("saving the website chat AI panel", () => {
  it.each([
    ["the testing emails fail to save", "Couldn't save the testing emails, so AI replies to new website chats are off for now. Save again to finish."],
    ["switching on fails", "Couldn't switch AI replies to new website chats on, so they are off for now. Save again to finish."],
  ])("when %s, keeps what the owner asked for, says AI replies are off, and saving again sends it", async (_case, error) => {
    await mount();
    await edit();
    answer(500, { error, aiOff: true });
    await click(saveButton());
    await settle();

    expect(toast.error).toHaveBeenCalledWith(error);
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("AI replies are off for now");
    expect(emails().value).toBe("New@example.com\nsecond@example.com");
    expect(share().getAttribute("aria-valuenow")).toBe("40");
    expect(host.querySelector<HTMLButtonElement>("#chat-ai-enabled")?.getAttribute("aria-checked")).toBe("true");

    answer(200, { ok: true, settings: { ...stored, sharePercent: 40, testEmails: ["new@example.com", "second@example.com"] } });
    await click(saveButton());
    await settle();
    expect(sent(1)).toEqual({ ...stored, sharePercent: 40, testEmails: ["New@example.com", "second@example.com"] });
    expect(sent(1)).toEqual(sent(0));
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(emails().value).toBe("new@example.com\nsecond@example.com");
  });

  it("moves the share in steps of 5 and shows what it means", async () => {
    await mount();
    expect(share().getAttribute("aria-valuenow")).toBe("10");
    await act(async () => press(share(), "End"));
    expect(share().getAttribute("aria-valuenow")).toBe("100");
    expect(host.textContent).toContain("Every new chat");
    await act(async () => press(share(), "Home"));
    expect(host.textContent).toContain("Test emails only");
  });

  it("opens the note on marks from the info button", async () => {
    await mount();
    await click(byLabel("About these figures")!);
    await settle();
    expect(document.body.textContent).toContain("Chats and marks are deleted after 12 months.");
  });

  it("shows no AI-off note when nothing was changed", async () => {
    await mount();
    answer(500, { error: "Couldn't save the website chat AI settings. Nothing was changed.", aiOff: false });
    await click(saveButton());
    await settle();
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(toast.error).toHaveBeenCalledWith("Couldn't save the website chat AI settings. Nothing was changed.");
  });
});
