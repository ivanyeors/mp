// @vitest-environment jsdom
import { StrictMode, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@/components/block-editor/__tests__/dom";

const h = vi.hoisted(() => ({
  claim: vi.fn<() => Promise<{ ok: true } | { ok: false; error: string }>>(),
}));

vi.mock("@/app/[lang]/account/activity-actions", () => ({ claimGoogleReview: h.claim }));

const { GoogleStepCard } = await import("../google-step");

const URL = "https://g.page/r/CfdGhvgB1hwUEBM/review";
const WORDS = "It stays the same height all night.";

let root: Root | null = null;
let host: HTMLElement;

beforeEach(() => {
  h.claim.mockReset();
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  vi.unstubAllGlobals();
});

async function mount(over: Partial<Parameters<typeof GoogleStepCard>[0]> = {}) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <StrictMode>
        <GoogleStepCard headingId="g" forLine="For your Basic Mpillow review · sent Wed 16 Dec" points={50} text={WORDS} url={URL} claimed={false} {...over} />
      </StrictMode>,
    ),
  );
}

const button = (label: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === label);
const click = (el: Element | undefined) => act(async () => void el!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
const THANKS = "Thanks. Points land once our team finds it on Google.";

describe("the Google step", () => {
  it("calls the action once for I've posted it, then shows the thanks line in place of the card", async () => {
    let answer: (r: { ok: true }) => void = () => {};
    h.claim.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    await mount();

    await click(button("I've posted it"));
    expect(button("I've posted it")?.disabled).toBe(true);
    await click(button("I've posted it"));
    await act(async () => answer({ ok: true }));

    expect(h.claim).toHaveBeenCalledTimes(1);
    expect(h.claim).toHaveBeenCalledWith();
    expect(host.querySelector('[role="status"]')?.textContent).toContain(THANKS);
    expect(button("I've posted it")).toBeUndefined();
    expect(host.textContent).not.toContain("Share it on Google too");
  });

  it("keeps the card and says why when the claim is refused", async () => {
    h.claim.mockResolvedValue({ ok: false, error: "Write a review on mpillow.com first." });
    await mount();
    await click(button("I've posted it"));
    expect(h.claim).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[role="alert"]')?.textContent).toBe("Write a review on mpillow.com first.");
    expect(host.textContent).toContain("Share it on Google too");
    expect(host.textContent).not.toContain(THANKS);
  });

  it("shows the thanks line, and no button, for a Customer who already said so", async () => {
    await mount({ claimed: true });
    expect(host.textContent).toContain(THANKS);
    expect(host.querySelectorAll("button")).toHaveLength(0);
  });

  it("thanks without promising points when points_google_review is 0", async () => {
    await mount({ claimed: true, points: 0 });
    expect(host.textContent).toContain("Thanks for sharing your review on Google.");
    expect(host.textContent).not.toMatch(/points|\+\d/i);
  });

  it("copies the review's words to the clipboard", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    await mount();
    await click(button("Copy my review"));
    expect(writeText).toHaveBeenCalledWith(WORDS);
    expect(button("Copied")).toBeDefined();
    expect(h.claim).not.toHaveBeenCalled();
  });

  it("shows the words to copy by hand when the clipboard refuses", async () => {
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: () => Promise.reject(new Error("denied")) } });
    await mount();
    await click(button("Copy my review"));
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Could not copy it.");
    expect(host.textContent).toContain(WORDS);
  });

  it("opens the Google review link in a new tab", async () => {
    await mount();
    const link = [...host.querySelectorAll("a")].find((a) => a.textContent?.trim() === "Open Google Maps");
    expect(link?.getAttribute("href")).toBe(URL);
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(link?.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("offers no copy button for a review with no words", async () => {
    await mount({ text: null });
    expect(button("Copy my review")).toBeUndefined();
    expect(button("I've posted it")).toBeDefined();
  });
});
