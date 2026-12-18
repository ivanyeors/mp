import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import { metadata as settingsMetadata } from "@/app/[lang]/settings/layout";
import { metadata as resultsMetadata } from "@/app/[lang]/results/layout";
import { metadata as sunburstMetadata } from "@/app/[lang]/sunburst-demo/layout";

describe("pages kept out of search", () => {
  it("the Admin Panel, fitting results and the sunburst demo are noindex, nofollow", () => {
    for (const meta of [settingsMetadata, resultsMetadata, sunburstMetadata]) {
      expect(meta.robots).toEqual({ index: false, follow: false });
    }
  });

  it("robots.txt disallows the country picker so its ?from= copies are not crawled", () => {
    const rules = [robots().rules].flat();
    expect(rules[0]?.disallow).toContain("/*/country");
  });
});
