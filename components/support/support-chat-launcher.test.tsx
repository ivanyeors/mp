import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { SUPPORT_WHATSAPP_URL } from "@/lib/contact";
import { Launcher } from "./support-chat-launcher";

const html = renderToString(
  <Launcher
    me={{ status: "anon" }}
    verified={null}
    onForgetVerified={() => {}}
    error={null}
    draft=""
    setDraft={() => {}}
    onSend={async () => true}
    onShowHistory={() => {}}
  />,
);

describe("support chat launcher", () => {
  it("links to the staffed WhatsApp line in a new tab", () => {
    const link = html.match(/<a\b[^>]*>(?:(?!<\/a>)[\s\S])*Chat on WhatsApp<\/a>/)?.[0] ?? "";
    expect(link).toContain(`href="${SUPPORT_WHATSAPP_URL}"`);
    expect(link).toContain('target="_blank"');
    expect(link).toContain('rel="noopener noreferrer"');
    expect(SUPPORT_WHATSAPP_URL).toBe("https://wa.me/6587805311");
  });
});
