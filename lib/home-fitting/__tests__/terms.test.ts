import { describe, expect, it } from "vitest";

import { homeFittingFaqIn } from "@/lib/home-fitting/faq";
import { DEFAULT_HOME_FITTING_TERMS, fillHomeFittingCopy, type HomeFittingTerms } from "@/lib/home-fitting/terms";
import { enUS } from "@/lib/i18n/messages/en-US";
import { zhCN } from "@/lib/i18n/messages/zh-CN";
import { PAGE_FAQ_DEFAULTS } from "@/lib/page-faq/defaults";
import { DEFAULT_SERVICE_COPY_VALUES, interpolateServiceCopyDeep } from "@/lib/pricing/service-copy";

const FAQ = PAGE_FAQ_DEFAULTS.find((d) => d.surfaceKey === "home-fitting")!;

function shown(messages: typeof enUS, terms: Partial<HomeFittingTerms>): string {
  const { phrases, ...copy } = messages.slides.homeFitting;
  const faq = FAQ.items.map((i) => i.content[messages === enUS ? "en-US" : "zh-CN"]);
  const filled = fillHomeFittingCopy({ copy, faq }, { ...DEFAULT_HOME_FITTING_TERMS, ...terms }, phrases);
  return JSON.stringify(interpolateServiceCopyDeep(filled, DEFAULT_SERVICE_COPY_VALUES));
}

describe("home fitting copy", () => {
  it("says there is no call-out fee, and never $0, when the fee is 0", () => {
    const en = shown(enUS, { fee: 0 });
    expect(en.match(/There's no call-out fee, and nothing is charged when you book\./g)).toHaveLength(2);
    expect(en).not.toMatch(/\$0\b|home visit fee is/);
    const zh = shown(zhCN, { fee: 0 });
    expect(zh.match(/不收上门费，预约时不收取任何费用。/g)).toHaveLength(2);
    expect(zh).not.toMatch(/\$0\b/);
  });

  it("states the amount, and not that there is none, when a fee is charged", () => {
    const en = shown(enUS, { fee: 80 });
    expect(en.match(/The home visit fee is \$80\. You pay it online when you book, and that confirms your visit\./g)).toHaveLength(2);
    expect(en).not.toContain("no call-out fee");
    expect(en).not.toContain("Nothing is charged");
    const zh = shown(zhCN, { fee: 80 });
    expect(zh.match(/上门费为 \$80，预约时在线支付，付款后预约即确认。/g)).toHaveLength(2);
    expect(zh).not.toContain("不收上门费");
  });

  it("promises neither a fee nor none when the fee could not be read", () => {
    const en = shown(enUS, { fee: null });
    expect(en.match(/We'll confirm any home visit fee when you book\./g)).toHaveLength(2);
    expect(en).not.toMatch(/no call-out fee|\$0\b|home visit fee is/);
    expect(shown(zhCN, { fee: null })).not.toMatch(/不收上门费|\$0\b|\{\w+\}/);
  });

  it.each([enUS, zhCN])("leaves no placeholder unfilled", (messages) => {
    expect(shown(messages, { fee: 80 })).not.toMatch(/\{\w+\}/);
  });

  it("takes the visit length and lead time from Settings", () => {
    const en = shown(enUS, { visitMinutes: 75, extraPersonMinutes: 20, leadDays: 5 });
    expect(en).toContain("A visit takes about 75 minutes.");
    expect(en).toContain("About 75 minutes for one person, and around 20 minutes more for each extra person.");
    expect(en).toContain("Home visits can be booked from 5 days ahead.");
  });

  it("gives whole hours as hours, in both languages", () => {
    const en = shown(enUS, { visitMinutes: 180, extraPersonMinutes: 0 });
    expect(en).toContain("A visit takes about 3 hours.");
    expect(en).toContain("About 3 hours, for one person or a group.");
    expect(en).not.toContain("180");
    const zh = shown(zhCN, { visitMinutes: 180, extraPersonMinutes: 60 });
    expect(zh).toContain("一人约 3 小时，每增加一人约多 60 分钟");
  });

  it("reads naturally when Settings adds no time per person or no lead time", () => {
    expect(shown(enUS, { extraPersonMinutes: 0 })).not.toContain("around 0 minutes");
    expect(shown(enUS, { leadDays: 0 })).toContain("Home visits can be booked for the same day.");
    expect(shown(enUS, { leadDays: 1 })).toContain("Home visits can be booked from the next day.");
  });
});

describe("home fitting FAQ", () => {
  it("shows nothing when Staff hid the set, rather than the code's copy", () => {
    expect(homeFittingFaqIn("en-US", null)).toBeNull();
  });
});
