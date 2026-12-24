import { describe, expect, it } from "vitest";

import { SUPPORTED_LOCALES } from "@/lib/i18n/locales";
import { buildLlmsIndex } from "@/lib/seo/llms-index";
import { LEARN_PAGE_KEYS, LEARN_PAGE_META, learnPageMetadata, learnPagePath, publicLearnPageKeys } from "@/lib/seo/learn-pages";
import { MAX_META_DESCRIPTION_CHARS, MIN_META_DESCRIPTION_CHARS } from "@/lib/seo/meta-description";
import { isSitePage, isSiteSection } from "@/lib/routing/site-pages";
import { findClaims, namesMedicalCondition } from "@/lib/claims";

const SUFFIX = " | Mpillow";

function shownTitle(title: unknown): string {
  if (typeof title === "string") return title + SUFFIX;
  return (title as { absolute: string }).absolute;
}

const cases = LEARN_PAGE_KEYS.flatMap((key) => SUPPORTED_LOCALES.map((locale) => [key, locale] as const));

describe("pages for the Learn more popups", () => {
  it("are the six popups that have no shop page", () => {
    expect([...LEARN_PAGE_KEYS].map(learnPagePath).sort()).toEqual(
      ["/ambassadors", "/bolster", "/guides/pillow-size", "/home-fitting", "/mpillow-basic", "/mpillow-premium"],
    );
  });

  it.each(cases)("%s %s has a title that fits a result and names the brand once", (key, locale) => {
    const title = shownTitle(learnPageMetadata(key, locale).title);
    expect(title.length).toBeLessThanOrEqual(60);
    expect(title.split(" | ").filter((part) => /^Mpillow\b/.test(part))).toHaveLength(1);
  });

  it.each(cases)("%s %s has a description that fills a snippet", (key, locale) => {
    const { description } = LEARN_PAGE_META[key][locale];
    expect(description.length).toBeGreaterThanOrEqual(MIN_META_DESCRIPTION_CHARS);
    expect(description.length).toBeLessThanOrEqual(MAX_META_DESCRIPTION_CHARS);
  });

  it.each(cases)("%s %s is self-canonical with both languages", (key, locale) => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://www.mpillow.com";
    const meta = learnPageMetadata(key, locale);
    const segment = locale === "zh-CN" ? "zh-sg" : "en-sg";
    expect(String(meta.alternates?.canonical)).toBe(`https://www.mpillow.com/${segment}${learnPagePath(key)}`);
    expect(Object.keys(meta.alternates?.languages ?? {}).sort()).toEqual(["en-SG", "x-default", "zh-SG"]);
  });

  it.each(LEARN_PAGE_KEYS)("%s is a known page, so its unprefixed address gets a language", (key) => {
    const path = learnPagePath(key);
    expect(isSitePage(path)).toBe(true);
    expect(isSitePage(`/zh-sg${path}`)).toBe(true);
    expect(isSiteSection(path.split("/")[1])).toBe(true);
  });

  it.each(cases)("%s %s copy stays claim-safe", (key, locale) => {
    for (const text of Object.values(LEARN_PAGE_META[key][locale])) {
      expect(findClaims(text), text).toEqual([]);
      expect(namesMedicalCondition(text), text).toBe(false);
    }
  });

  it("are listed for AI crawlers", () => {
    const llms = buildLlmsIndex([], { homeVisitsOn: true });
    for (const key of LEARN_PAGE_KEYS) expect(llms).toContain(`/en-sg${learnPagePath(key)}`);
  });

  it("leave home fitting out while home visits are off", () => {
    expect(buildLlmsIndex([])).not.toContain("home-fitting");
    expect(publicLearnPageKeys({ homeVisitsOn: false })).toEqual(LEARN_PAGE_KEYS.filter((k) => k !== "home-fitting"));
  });
});
