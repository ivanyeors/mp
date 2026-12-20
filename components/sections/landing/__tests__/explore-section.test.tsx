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

  it("takes title, body, label, image and alt from the section content", () => {
    const html = renderToStaticMarkup(
      <ExploreSection
        section={section({ title: "T", body: "B", buttonLabel: "Go", image: "/x.webp", alt: "X" })}
        messages={enUS}
        locale="zh-CN"
      />,
    );
    expect(text(html)).toContain("T");
    expect(text(html)).toContain("Go");
    expect(html).toContain('alt="X"');
    expect(html).toContain("x.webp");
    expect(html).toContain('href="/zh-sg/explore"');
  });
});
