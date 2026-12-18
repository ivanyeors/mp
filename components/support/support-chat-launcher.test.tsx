import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { SUPPORT_WHATSAPP_URL } from "@/lib/contact";
import type { TeamNow } from "@/lib/support/team-hours";
import { Launcher } from "./support-chat-launcher";

function render(team: TeamNow | null, ai = false) {
  return renderToString(
    <Launcher
      me={{ status: "anon", team, ai }}
      verified={null}
      onForgetVerified={() => {}}
      error={null}
      draft=""
      setDraft={() => {}}
      onSend={async () => true}
      onShowHistory={() => {}}
    />,
  );
}

const fromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
const nextWeek = fromNow(3 * 24 * 60);
const html = render({ open: true, closesAt: fromNow(60), nextOpening: nextWeek });

describe("support chat launcher", () => {
  it("links to the staffed WhatsApp line in a new tab", () => {
    const link = html.match(/<a\b[^>]*>(?:(?!<\/a>)[\s\S])*Chat on WhatsApp<\/a>/)?.[0] ?? "";
    expect(link).toContain(`href="${SUPPORT_WHATSAPP_URL}"`);
    expect(link).toContain('target="_blank"');
    expect(link).toContain('rel="noopener noreferrer"');
    expect(SUPPORT_WHATSAPP_URL).toBe("https://wa.me/6587805311");
  });

  it("promises minutes only inside Team hours, and says when the team is back outside them", () => {
    const outside = render({ open: false, closesAt: null, nextOpening: nextWeek });
    expect(html).toContain("within a few minutes");
    expect(html).not.toContain("back ");
    expect(outside).not.toContain("within a few minutes");
    expect(outside).toMatch(/back (Sun|Mon|Tue|Wed|Thu|Fri|Sat) at \d/);
  });

  it("stops promising minutes once the page is still open after Team hours closed", () => {
    const stale = render({ open: true, closesAt: fromNow(-20), nextOpening: nextWeek });
    expect(stale).not.toContain("within a few minutes");
    expect(stale).not.toContain("back ");
    expect(stale).toContain("replies here in this chat");
  });

  it("stops saying when the team is back once that time has passed", () => {
    const stale = render({ open: false, closesAt: null, nextOpening: fromNow(-20) });
    expect(stale).not.toContain("back ");
    expect(stale).not.toContain("within a few minutes");
    expect(stale).toContain("replies here in this chat");
  });

  it("makes no time claim when Team hours are unknown", () => {
    const unknown = render(null);
    expect(unknown).toContain("replies here in this chat");
    expect(unknown).not.toContain("within a few minutes");
    expect(unknown).not.toContain("back ");
  });
});

describe("support chat launcher when every new chat gets the AI", () => {
  const open = { open: true, closesAt: fromNow(60), nextOpening: nextWeek };

  it("keeps the neutral team copy unless GET said ai: true", () => {
    expect(html).not.toContain("AI assistant");
    expect(html).toContain("goes straight to our team");
  });

  it("says the AI answers in seconds and when the team is around", () => {
    const ai = render(open, true);
    expect(ai).toContain("AI assistant replies in seconds · team within a few minutes");
    expect(ai).toContain("The AI assistant answers in seconds, and the team can join at any time.");
    expect(ai).not.toContain("goes straight to our team");
    expect(render({ open: false, closesAt: null, nextOpening: nextWeek }, true)).toMatch(/AI assistant replies in seconds · team back \w+ at \d/);
  });
});
