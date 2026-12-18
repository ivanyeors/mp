// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { settle } from "@/components/block-editor/__tests__/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { findClaims } from "@/lib/claims";
import { SUPPORT_WHATSAPP_DISPLAY, SUPPORT_WHATSAPP_URL } from "@/lib/contact";
import type { ChatMessageView } from "@/lib/support/chat";
import type { SupportChatState } from "./support-chat-engine";
import type { ActiveChat } from "./use-support-chat";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/en-sg/support",
  useRouter: () => ({ push: () => undefined, prefetch: () => undefined }),
}));

Element.prototype.scrollTo ??= () => undefined;

const { default: SupportChatWindow } = await import("./support-chat-window");

const at = (min: number) => `2026-12-17T02:${String(min).padStart(2, "0")}:00Z`;
const messages: ChatMessageView[] = [
  { id: "1", sender: "customer", body: "Which size fits me?", staffName: null, createdAt: at(1) },
  { id: "2", sender: "ai", body: "Most people choose Mpillow Premium.", staffName: null, createdAt: at(2) },
];

function active(handler: "ai" | "team", handedOffAt: string | null = null, status: "open" | "ended" = "open"): ActiveChat {
  return {
    chat: { id: "c1", ref: "AB12CD", status, name: "Ann", email: "ann@example.com", hasAccount: false, createdAt: at(0), endedAt: null, handler, aiTyping: false, handoffReason: null, handedOffAt, handoffUnposted: false },
    token: "tok",
    messages,
    delivered: true,
  };
}

let root: Root | null = null;

function mount(chat: ActiveChat) {
  const state = {
    chat: { me: { status: "anon" }, active: chat, verified: null, error: null, handOff: async () => undefined },
    view: "open",
    setView: () => {},
    draft: "",
    setDraft: () => {},
    unread: 0,
  } as unknown as SupportChatState;
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<SupportChatWindow state={state} />));
}

afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  await settle();
});

const optionsButton = () => document.querySelector<HTMLButtonElement>('header button[aria-label="Chat options"]');
const menuItem = () =>
  [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((el) => el.textContent?.trim() === "About this assistant") ?? null;

const key = (el: Element, k: string) =>
  act(() => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
  });

async function openFromHeader(): Promise<HTMLElement | null> {
  const options = optionsButton()!;
  act(() => options.focus());
  key(options, "Enter");
  await settle(20);
  const item = menuItem();
  if (!item) return null;
  key(item, "Enter");
  await settle(50);
  return dialog();
}
const introTrigger = () =>
  [...document.querySelectorAll<HTMLButtonElement>('[role="log"] button')].find((b) => b.textContent === "About this assistant") ?? null;
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');

async function open(trigger: HTMLButtonElement) {
  act(() => trigger.focus());
  act(() => trigger.click());
  await settle(20);
  const card = dialog();
  if (!card) throw new Error("the info card did not open");
  return card;
}

const plain = (el: HTMLElement) => (el.textContent ?? "").replace(/\s+/g, " ");

describe("the assistant info card", () => {
  it("opens by keyboard from the chat header's options menu, is a named dialog, and closes with Escape back to that button", async () => {
    mount(active("ai"));
    const trigger = optionsButton();
    expect(trigger?.tagName).toBe("BUTTON");
    expect(trigger!.disabled).toBe(false);
    expect(trigger!.getAttribute("tabindex")).not.toBe("-1");

    const card = await openFromHeader();
    if (!card) throw new Error("the info card did not open from the header");
    const titleId = card.getAttribute("aria-labelledby");
    expect(titleId && document.getElementById(titleId)?.textContent).toBe("About this assistant");
    expect(card.contains(document.activeElement)).toBe(true);

    key(document.activeElement!, "Escape");
    await settle(20);
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(document.querySelector('section[aria-label="Your chat with mpillow"]')).not.toBeNull();
  });

  it("says what it can do, what it can't, that it can be wrong, how messages are handled, and how to report a problem", async () => {
    mount(active("ai"));
    const card = (await openFromHeader())!;
    const text = plain(card);

    const headings = [...card.querySelectorAll("h3")].map((h) => h.textContent);
    expect(headings).toEqual(["What it can do", "What it can't do", "It can be wrong", "Your messages", "Report a problem"]);

    expect(text).toMatch(/an AI, not a person/);
    expect(text).toMatch(/Answer questions from information Mpillow has published/);
    expect(text).toContain("look up your own orders, appointments, returns and, where points are offered, your points, for 24 hours after the chat starts");
    for (const cannot of ["Change anything for you", "Book, move or cancel a fitting", "Give medical advice", "Act on a request about your personal data", "Answer in a language other than English. It's built to pass those messages to our team."]) {
      expect(text).toContain(cannot);
    }
    expect(text).toMatch(/can get things wrong/);
    expect(text).toContain("“Talk to the team” at any time");
    expect(text).toMatch(/sent to Anthropic/);

    const privacy = [...card.querySelectorAll("a")].find((a) => a.textContent === "How we handle chat messages");
    expect(privacy?.getAttribute("href")).toBe("/en-sg/privacy-policy#website-chat");
    const whatsapp = [...card.querySelectorAll("a")].find((a) => a.getAttribute("href") === SUPPORT_WHATSAPP_URL);
    expect(whatsapp?.textContent).toContain(SUPPORT_WHATSAPP_DISPLAY);
    expect(text).toMatch(/If a reply looks wrong, tell us on WhatsApp/);

    expect(findClaims(text)).toEqual([]);
  });

  it("also opens from the intro bubble's About this assistant link", async () => {
    mount(active("ai"));
    const trigger = introTrigger();
    expect(trigger).not.toBeNull();
    const card = await open(trigger!);
    expect(plain(card)).toContain("What it can't do");
  });

  it("stays on a chat the AI answered before a Handoff, and is absent from a chat only the team answers", async () => {
    mount(active("team", at(3)));
    expect(introTrigger()).not.toBeNull();
    expect(await openFromHeader()).not.toBeNull();
    act(() => root?.unmount());
    document.body.innerHTML = "";

    mount(active("team"));
    expect(introTrigger()).toBeNull();
    expect(await openFromHeader()).toBeNull();
    expect(optionsButton()).not.toBeNull();
  });

  it("only offers Talk to the team when the chat shows that control, and otherwise says how to reach the team", async () => {
    const wrongLine = (card: HTMLElement) => {
      const heading = [...card.querySelectorAll("h3")].find((h) => h.textContent === "It can be wrong");
      return plain(heading!.parentElement!).replace("It can be wrong", "").trim();
    };
    const talkButton = () => [...document.querySelectorAll("button")].some((b) => b.textContent?.trim() === "Talk to the team");

    mount(active("ai"));
    expect(talkButton()).toBe(true);
    expect(wrongLine(await open(introTrigger()!))).toBe(
      "It can get things wrong. Check anything important with our team: choose “Talk to the team” at any time and a person will reply here.",
    );
    act(() => root?.unmount());
    document.body.innerHTML = "";

    mount(active("team", at(3)));
    expect(talkButton()).toBe(false);
    const handedOff = wrongLine(await open(introTrigger()!));
    expect(handedOff).toBe("It can get things wrong. Our team has this chat now and will reply here.");
    expect(handedOff).not.toContain("Talk to the team");
    act(() => root?.unmount());
    document.body.innerHTML = "";

    mount(active("ai", null, "ended"));
    expect(talkButton()).toBe(false);
    const ended = wrongLine(await open(introTrigger()!));
    expect(ended).toBe(
      "It can get things wrong. This chat has ended, so to check anything with our team, start a new chat or message us on WhatsApp.",
    );
    expect(ended).not.toContain("Talk to the team");
  });

  it("says topics are noted without personal details, beside slice 09's five parts, in the wording recorded in the PRD (slice 19)", async () => {
    mount(active("ai"));
    const card = (await openFromHeader())!;
    const headings = [...card.querySelectorAll("h3")].map((h) => h.textContent);
    expect(headings).toEqual(["What it can do", "What it can't do", "It can be wrong", "Your messages", "Report a problem"]);

    const yourMessages = plain([...card.querySelectorAll("h3")].find((h) => h.textContent === "Your messages")!.parentElement!);
    const line = "It also notes the topics of your questions, leaving out personal details, so we can see what people ask about and improve our answers.";
    expect(yourMessages).toContain(`sent to Anthropic, our AI provider, to write its replies. ${line} How we handle chat messages`);

    const text = plain(card);
    expect(text).toMatch(/Answer questions from information Mpillow has published/);
    expect(text).toContain("Book, move or cancel a fitting");
    expect(text).toMatch(/can get things wrong/);
    expect(text).toMatch(/If a reply looks wrong, tell us on WhatsApp/);
    expect(findClaims(text)).toEqual([]);

    const prd = readFileSync(join(process.cwd(), ".claude/PRD-chat-ai-replies/chat-ai-replies-prd.md"), "utf8");
    expect(prd.match(/^- \*\*Info card line:\*\* "(.+)"$/m)?.[1]).toBe(line);
  });
});
