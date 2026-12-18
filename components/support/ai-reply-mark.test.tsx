import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/support",
}));

const { MessageBubble } = await import("./support-chat-parts");
const { firstMarkedIndex } = await import("./ai-reply-mark");

const base = { id: "7", body: "The Mpillow Basic fits most.", staffName: null, createdAt: "2026-12-15T02:00:00Z" };
const onMark = async () => {};

describe("the Not helpful mark under an AI reply", () => {
  it("is a real button whose accessible name says it marks an AI reply", () => {
    const html = renderToString(<MessageBubble message={{ ...base, sender: "ai", aiMark: "none" }} showMeta onMark={onMark} />);
    expect(html).toMatch(/<button[^>]*type="button"[^>]*aria-label="Not helpful: mark this AI reply"/);
    expect(html).toContain("Not helpful");
  });

  it("is not offered under a Fixed reply, a Team reply, or once the chat has ended", () => {
    expect(renderToString(<MessageBubble message={{ ...base, sender: "ai" }} showMeta onMark={onMark} />)).not.toContain("Not helpful");
    expect(renderToString(<MessageBubble message={{ ...base, sender: "staff", aiMark: "none" }} showMeta onMark={onMark} />)).not.toContain(
      "Not helpful",
    );
    expect(renderToString(<MessageBubble message={{ ...base, sender: "ai", aiMark: "none" }} showMeta />)).not.toContain("Not helpful");
  });

  it("once marked, says so instead of offering the button again", () => {
    const html = renderToString(<MessageBubble message={{ ...base, sender: "ai", aiMark: "unhelpful" }} showMeta onMark={onMark} />);
    expect(html).toContain("Marked not helpful");
    expect(html).not.toContain("<button");
  });

  it("the follow-up line sits under the first marked reply only", () => {
    expect(firstMarkedIndex([{}, { aiMark: "none" }, { aiMark: "unhelpful" }, { aiMark: "unhelpful" }])).toBe(2);
    expect(firstMarkedIndex([{ aiMark: "none" }])).toBe(-1);
  });
});
