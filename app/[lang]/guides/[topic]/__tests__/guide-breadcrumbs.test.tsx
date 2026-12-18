import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { getGuideContent } from "@/lib/seo/guides-content";
import { getSiteOrigin } from "@/lib/site-url";

vi.mock("@/lib/seo/topic-reviews-loader", () => ({ getTopicReviews: async () => [] }));

const { default: GuideHubPage } = await import("@/app/[lang]/guides/[topic]/page");

async function render(lang: string, topic: string) {
  const html = renderToStaticMarkup(await GuideHubPage({ params: Promise.resolve({ lang, topic }) }));
  const scripts = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) =>
    JSON.parse(m[1]),
  );
  return { html, lists: scripts.filter((s) => s["@type"] === "BreadcrumbList") };
}

describe.each([
  ["en-US", "en-sg", "Home"],
  ["zh-CN", "zh-sg", "首页"],
])("a %s guide page", (lang, segment, home) => {
  it("renders a breadcrumb nav and exactly one matching BreadcrumbList: Home > guide", async () => {
    const guide = getGuideContent("custom-pillow", lang as "en-US" | "zh-CN")!;
    const { html, lists } = await render(lang, "custom-pillow");

    const nav = html.match(/<nav aria-label="Breadcrumb"[\s\S]*?<\/nav>/)?.[0];
    expect(nav).toBeDefined();
    expect(nav).toContain(`href="/${segment}"`);
    expect(nav).toContain(`>${home}</a>`);
    expect(nav).toContain('aria-current="page"');
    expect(nav).toContain(guide.h1);
    expect(nav).not.toContain("Guides");

    expect(lists).toHaveLength(1);
    const origin = getSiteOrigin();
    expect(lists[0].itemListElement).toEqual([
      { "@type": "ListItem", position: 1, name: home, item: `${origin}/${segment}` },
      { "@type": "ListItem", position: 2, name: guide.h1, item: `${origin}/${segment}/guides/custom-pillow` },
    ]);
  });
});
