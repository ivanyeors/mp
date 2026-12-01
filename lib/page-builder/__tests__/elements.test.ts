import { describe, expect, it } from "vitest";

import { getMessages } from "@/lib/i18n/messages";
import {
  elementFieldErrors,
  renderableElements,
  sectionElementErrors,
  sectionElementIssues,
  sectionElements,
  withSectionElements,
  writeSectionElements,
  type SectionElement,
} from "@/lib/page-builder/elements";
import { resolveContentLocale } from "@/lib/page-builder/locale";
import { sectionContentErrors } from "@/lib/page-builder/validation";

const rendered = (sectionType: string, content: Record<string, unknown>, locale: "en-US" | "zh-CN") =>
  renderableElements(resolveContentLocale(withSectionElements(sectionType, content), locale).elements);

const button = (over: Record<string, unknown> = {}) => ({
  id: "b1",
  type: "button",
  label: { "en-US": "Shop" },
  url: "/shop",
  ...over,
});

describe("a section saved before elements", () => {
  const legacy = {
    image: "/DSC03705.webp",
    title: "Give the Gift of Better Sleep",
    subtitle: { "en-US": "Gift vouchers in $100 and $200.", "zh-CN": "礼券" },
    buttonLabel: "Shop Gift Voucher",
  };

  it("renders its title, subtitle and button as a heading, text and button", () => {
    expect(rendered("shop_cta", legacy, "en-US")).toEqual([
      { id: "legacy-heading", type: "heading", text: "Give the Gift of Better Sleep" },
      { id: "legacy-text", type: "text", text: "Gift vouchers in $100 and $200." },
      { id: "legacy-button", type: "button", label: "Shop Gift Voucher", url: "/shop", style: "primary" },
    ]);
  });

  it("keeps the Chinese page's fallbacks: no English words, the translated Shop now", () => {
    expect(rendered("shop_cta", legacy, "zh-CN")).toEqual([
      { id: "legacy-text", type: "text", text: "礼券" },
      { id: "legacy-button", type: "button", label: getMessages("zh-CN").common.shopNow, url: "/shop", style: "primary" },
    ]);
  });

  it("keeps its own button link", () => {
    const [el] = rendered("shop_cta", { buttonUrl: "/mp-config" }, "en-US");
    expect(el).toMatchObject({ type: "button", url: "/mp-config", label: getMessages("en-US").common.shopNow });
  });

  it("opens in the editor as those elements and saves as elements only", () => {
    const seeded = sectionElements("shop_cta", legacy);
    expect(seeded.map((el) => el.type)).toEqual(["heading", "text", "button"]);
    const saved = writeSectionElements("shop_cta", legacy, seeded.slice(0, 2));
    expect(Object.keys(saved).sort()).toEqual(["elements", "image"]);
    expect(rendered("shop_cta", saved, "en-US").map((el) => el.type)).toEqual(["heading", "text"]);
  });

  it("turns a text and image section's title and description into elements", () => {
    expect(rendered("custom_text_image", { title: "Hello", description: "World" }, "en-US")).toEqual([
      { id: "legacy-heading", type: "heading", text: "Hello" },
      { id: "legacy-text", type: "text", text: "World" },
    ]);
  });
});

describe("stored elements", () => {
  it("an emptied list stays empty instead of bringing the old button back", () => {
    expect(rendered("shop_cta", { title: "Old", elements: [] }, "en-US")).toEqual([]);
  });

  it("keeps type, link and style on the Chinese page and drops elements with no Chinese words", () => {
    const elements: SectionElement[] = [
      { id: "h", type: "heading", text: { "en-US": "English only" } },
      { id: "b", type: "button", label: { "en-US": "Shop", "zh-CN": "选购" }, url: "/shop", style: "secondary" },
    ];
    expect(rendered("shop_cta", { elements }, "zh-CN")).toEqual([
      { id: "b", type: "button", label: "选购", url: "/shop", style: "secondary" },
    ]);
  });

  it("splits a list into bullets and never renders a link we would not accept", () => {
    const out = renderableElements([
      { id: "l", type: "list", text: "- One\n\n• Two\nThree" },
      { id: "x", type: "button", label: "Bad", url: "javascript:alert(1)" },
      { id: "y", type: "button", label: "Bad", url: "//evil.example" },
      { id: "z", type: "video", text: "unknown kind" },
      "not an element",
    ]);
    expect(out).toEqual([{ id: "l", type: "list", items: ["One", "Two", "Three"] }]);
  });

  it("a section with no slot ignores stored elements", () => {
    expect(sectionElements("hero", { elements: [button()] })).toEqual([]);
  });
});

describe("what the server accepts", () => {
  const errors = (sectionType: string, elements: unknown) => sectionElementErrors(sectionType, { elements });

  it("accepts a heading, text, list and buttons", () => {
    expect(
      errors("shop_cta", [
        { id: "e", type: "eyebrow", text: "Christmas" },
        { id: "h", type: "heading", text: { "en-US": "Gift better sleep", "zh-CN": "送出好眠" } },
        { id: "t", type: "text", text: "Vouchers in $100 and $200." },
        { id: "l", type: "list", text: "One\nTwo" },
        button(),
        button({ id: "b2", url: "https://example.com/x", style: "link" }),
      ]),
    ).toEqual([]);
  });

  it("accepts the banner copy the site already runs", () => {
    expect(errors("shop_cta", [{ id: "t", type: "text", text: "Treat your loved ones to restful nights." }])).toEqual([]);
  });

  it("content with no elements key is untouched", () => {
    expect(sectionElementErrors("hero", { title: "x" })).toEqual([]);
    expect(sectionContentErrors("shop_cta", { title: "x" })).toEqual([]);
  });

  it.each([
    ["a javascript: link", [button({ url: "javascript:alert(1)" })], /must start with \/ or https/],
    ["a protocol-relative link", [button({ url: "//evil.example" })], /must start with \/ or https/],
    ["an http link", [button({ url: "http://example.com" })], /must start with \/ or https/],
    ["a button with no link", [button({ url: " " })], /add its link/],
    ["a button with no label", [button({ label: undefined })], /give the button a label/],
    ["an unknown style", [button({ style: "huge" })], /Primary, Secondary or Text link/],
    ["an unknown kind", [{ id: "x", type: "html", text: "<script>" }], /not a kind we have/],
    ["an element with no words", [{ id: "x", type: "heading" }], /has no words/],
    ["words that are not text", [{ id: "x", type: "text", text: { "en-US": 3 } }], /must be plain words/],
    ["an over-long heading", [{ id: "x", type: "heading", text: "a".repeat(121) }], /keep it to 120/],
    ["two elements sharing an id", [button(), button()], /needs an id of its own/],
    ["something that is not a list", { 0: button() }, /must be a list/],
    ["four buttons", [1, 2, 3, 4].map((n) => button({ id: `b${n}` })), /3 buttons or fewer/],
    ["nine elements", Array.from({ length: 9 }, (_, n) => ({ id: `t${n}`, type: "text", text: "x" })), /8 elements or fewer/],
  ])("rejects %s", (_name, elements, message) => {
    expect(errors("shop_cta", elements).join(" ")).toMatch(message);
  });

  it("rejects a kind the section's slot does not take, and elements on a section with no slot", () => {
    expect(errors("text_image", [{ id: "h", type: "heading", text: "x" }]).join(" ")).toMatch(/cannot go in this section/);
    expect(errors("text_image", [button()])).toEqual([]);
    expect(errors("hero", [button()]).join(" ")).toMatch(/does not take elements/);
  });

  it("is part of the check both write routes run", () => {
    expect(sectionContentErrors("shop_cta", { elements: [button({ url: "javascript:x" })] })).toHaveLength(1);
  });

  it("points each problem at its element and field for the editor", () => {
    const issues = sectionElementIssues("shop_cta", { elements: [button(), button({ id: "b2", url: "nope" })] });
    expect(elementFieldErrors(issues)).toEqual({ "elements.1.url": expect.stringMatching(/must start with/) });
  });
});
