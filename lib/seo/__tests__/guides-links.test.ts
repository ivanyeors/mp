import { describe, expect, it } from "vitest";

import { getGuideContent, type GuideTopic } from "@/lib/seo/guides-content";
import { SUPPORTED_LOCALES } from "@/lib/i18n/locales";
import { SLIDE_IN_PAGES } from "@/lib/slide-in-pages/pages";

const TOPICS: GuideTopic[] = ["neck-pain", "cervical-pillow", "custom-pillow"];
const hrefs = TOPICS.flatMap((topic) =>
  SUPPORTED_LOCALES.flatMap((locale) => getGuideContent(topic, locale)?.links.map((l) => l.href) ?? []),
);

describe("guide links", () => {
  it("never point at the /mp-basic alias", () => {
    expect(hrefs.length).toBeGreaterThan(0);
    expect(hrefs.filter((href) => href === "/mp-basic" || href.startsWith("/mp-basic/"))).toEqual([]);
  });

  it("send Mpillow Basic readers to its canonical page", () => {
    expect(hrefs).toContain(SLIDE_IN_PAGES["basic-mpillow"].path);
  });
});
