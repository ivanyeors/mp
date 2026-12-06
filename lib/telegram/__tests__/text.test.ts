import { describe, expect, it } from "vitest";
import {
  clipTelegram,
  joinTelegram,
  telegramCaptionFields,
  telegramLink,
  telegramMessageFields,
} from "@/lib/telegram/text";

const URL = "https://www.mpillow.com/settings/results/40e71aa5-d18a-4826-9ded-6941ceb14710";

function linked(t: { text: string; entities?: { offset: number; length: number; url: string }[] }) {
  return (t.entities ?? []).map((e) => ({ label: t.text.slice(e.offset, e.offset + e.length), url: e.url }));
}

describe("telegram text links", () => {
  it("shows the label, not the URL, and points the link at the URL", () => {
    const msg = joinTelegram(["💤 Held Result", "Email: a@b.test", "", telegramLink("🔗 Open Result", URL)]);
    expect(msg.text).toBe("💤 Held Result\nEmail: a@b.test\n\n🔗 Open Result");
    expect(msg.text).not.toContain("https://");
    expect(linked(msg)).toEqual([{ label: "🔗 Open Result", url: URL }]);
  });

  it("counts offsets in UTF-16 units, as Telegram does, so emoji before a link don't shift it", () => {
    const msg = joinTelegram(["💤", telegramLink("Open", URL)], " ");
    expect(msg.entities).toEqual([{ type: "text_link", offset: 3, length: 4, url: URL }]);
  });

  it("keeps links nested inside joined parts in place", () => {
    const inner = joinTelegram(["👤 Match: ", telegramLink("confirm", URL)], "");
    const msg = joinTelegram(["⭐ HEADER", inner, telegramLink("Maps", "https://maps.google.com/x")]);
    expect(linked(msg)).toEqual([
      { label: "confirm", url: URL },
      { label: "Maps", url: "https://maps.google.com/x" },
    ]);
  });

  it("leaves a URL Telegram can't open as a hidden link written out in full", () => {
    expect(telegramLink("Open Result", "http://localhost:3000/settings/results/1")).toEqual({
      text: "Open Result: http://localhost:3000/settings/results/1",
    });
  });

  it("clips text without leaving a link past the end", () => {
    const msg = joinTelegram(["abc", telegramLink("Open Result", URL), telegramLink("Later", URL)], " ");
    const clipped = clipTelegram(msg, 10, "…");
    expect(clipped.text).toBe("abc Open…");
    expect(linked(clipped)).toEqual([{ label: "Open", url: URL }]);
  });

  it("never splits an emoji when clipping", () => {
    expect(clipTelegram("ab😅cd", 3).text).toBe("ab");
  });

  it("sends entities only when there are links", () => {
    expect(telegramMessageFields("plain")).toEqual({ text: "plain" });
    expect(telegramCaptionFields(telegramLink("Open", URL))).toEqual({
      caption: "Open",
      caption_entities: [{ type: "text_link", offset: 0, length: 4, url: URL }],
    });
  });
});
