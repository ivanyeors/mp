// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/en-sg/mbolster-config" }));
const asked = vi.hoisted(() => ({ times: 0 }));
vi.mock("@/components/slide-in-pages/mbolster-learn-more-slide-in", () => {
  asked.times += 1;
  return { MbolsterLearnMoreSheetInner: () => null };
});

const { LearnMoreButton } = await import("../learn-more-button");

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  vi.useRealTimers();
});

it("fetches the page behind Learn more once its link is on screen, before anyone presses it", async () => {
  vi.useFakeTimers();
  expect(asked.times).toBe(0);
  root = createRoot(document.createElement("div"));
  await act(async () => root!.render(<LearnMoreButton label="Learn more" className="" faq={null} />));
  expect(asked.times).toBe(0);
  await act(async () => vi.advanceTimersByTimeAsync(3_000));
  vi.useRealTimers();
  await vi.waitFor(() => expect(asked.times).toBe(1));
});
