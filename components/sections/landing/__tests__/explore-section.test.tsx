import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { enUS } from "@/lib/i18n/messages/en-US";
import type { LandingSection } from "@/lib/types/landing-sections";
import { ExploreSection } from "../explore-section";

const section = (content: Record<string, string> = {}): LandingSection =>
  ({ id: "explore", slug: "explore", section_type: "explore", position: 0, visible: true, content, created_at: "", updated_at: "" }) as LandingSection;

const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/&amp;/g, "&");

describe("ExploreSection", () => {
  it("renders the landing card from the messages, linked to Explore", () => {
    const html = renderToStaticMarkup(<ExploreSection section={section()} messages={enUS} locale="en-US" />);
    const m = enUS.home.explore;
    expect(text(html)).toContain(m.title);
    expect(text(html)).toContain(m.body);
    expect(text(html)).toContain(m.cta);
    expect(html).toContain(`alt="${m.alt}"`);
    expect(html).toContain('href="/en-sg/explore"');
    expect(html).toContain("explore-scenery.webp");
    expect(html).toContain("sm:min-h-72");
    expect(html).toContain("text-2xl font-bold tracking-tight text-white md:text-3xl");
    expect(html).not.toContain('data-card="explore-small"');
  });

  const html = (content: Record<string, string>, locale: "en-US" | "zh-CN" = "en-US") =>
    renderToStaticMarkup(<ExploreSection section={section(content)} messages={enUS} locale={locale} />);
  const inner = (markup: string, tag: string) => text(markup.match(new RegExp(`<${tag}[^>]*>(.*?)</${tag}>`))?.[1] ?? "");

  it("takes title, body, label, image and alt from the section content", () => {
    const markup = html(
      { title: "Override title here", body: "Override body copy here", buttonLabel: "Override label", image: "/custom-island.webp", alt: "Override alt" },
      "zh-CN",
    );
    expect(inner(markup, "h2")).toBe("Override title here");
    expect(inner(markup, "p")).toBe("Override body copy here");
    expect(inner(markup, "span")).toBe("Override label");
    expect(markup).toContain('alt="Override alt"');
    expect(markup).toContain("custom-island.webp");
    expect(markup).not.toContain("explore-scenery.webp");
    expect(markup).toContain('href="/zh-sg/explore"');
  });

  it("gives a custom image with no alt an empty alt", () => {
    const markup = html({ image: "/custom-island.webp" });
    expect(markup).toContain('alt=""');
    expect(markup).not.toContain(`alt="${enUS.home.explore.alt}"`);
    expect(markup).toContain("custom-island.webp");
  });

  it("falls back to the scenery and its alt when the image is empty", () => {
    const markup = html({ image: "" });
    expect(markup).toContain("explore-scenery.webp");
    expect(markup).toContain(`alt="${enUS.home.explore.alt}"`);
  });
});
