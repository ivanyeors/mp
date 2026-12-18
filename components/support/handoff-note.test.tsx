import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/support",
}));

const { HandoffNote, handoffNote, HANDOFF_UNPOSTED_NOTE, TalkToTeamButton } = await import("./support-chat-parts");

const soon = () => new Date(Date.now() + 3 * 86_400_000).toISOString();
const open = () => ({ open: true, closesAt: new Date(Date.now() + 3_600_000).toISOString(), nextOpening: soon() });
const closed = () => ({ open: false, closesAt: null, nextOpening: soon() });

describe("the Handoff note, by reason", () => {
  it("customer_asked inside Team hours: the team was asked to join", () => {
    expect(handoffNote(open(), { handoffReason: "customer_asked", handoffUnposted: false })).toBe(
      "I've asked the team to join. They usually reply within a few minutes.",
    );
  });

  it("any other reason outside Team hours: passed on, and when they're back", () => {
    expect(handoffNote(closed(), { handoffReason: "needs_action", handoffUnposted: false })).toMatch(
      /^I've passed this to the team\. They're back \w+ at \d+(:\d\d)?[ap]m and will reply here, and by email if you've left\.$/,
    );
  });

  it("while the notice is unposted: WhatsApp, and no claim that the team has it", () => {
    for (const handoffReason of ["customer_asked", "failed"]) {
      const text = handoffNote(open(), { handoffReason, handoffUnposted: true });
      expect(text).toBe(HANDOFF_UNPOSTED_NOTE);
      expect(text).not.toMatch(/asked the team|passed this/);
    }
    const html = renderToString(<HandoffNote text={HANDOFF_UNPOSTED_NOTE} whatsappUrl="https://wa.me/6500000000" />);
    expect(html).toMatch(/<a[^>]*href="https:\/\/wa\.me\/6500000000"[^>]*target="_blank"[^>]*>message us on WhatsApp<\/a>/);
    expect(html).toContain('role="status"');
  });
});

describe("the Talk to the team control", () => {
  it("is a real button with its words, and says it is busy while asking", () => {
    expect(renderToString(<TalkToTeamButton busy={false} onClick={() => {}} />)).toMatch(/<button[^>]*type="button"[^>]*>[\s\S]*Talk to the team<\/button>/);
    expect(renderToString(<TalkToTeamButton busy onClick={() => {}} />)).toMatch(/<button[^>]*disabled=""/);
  });
});
