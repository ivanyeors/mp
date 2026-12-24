import { describe, expect, it } from "vitest";
import { changesFilterOnly } from "./unless-filtering";

const place = (address: string) => {
  const { pathname, search } = new URL(address, "https://www.mpillow.com");
  return { pathname, search };
};

describe("a skeleton for a filtered address", () => {
  it.each([
    ["the first sort", "/en-sg/shop?sort=title", "/en-sg/shop"],
    ["the second", "/en-sg/shop?sort=newest", "/en-sg/shop?sort=title"],
    ["page 2", "/en-sg/shop?page=2", "/en-sg/shop"],
  ])("stays away on %s: what is shown is kept", (_name, to, shown) => {
    expect(changesFilterOnly(place(to), place(shown))).toBe(true);
  });

  it.each([
    ["a link on another page", "/en-sg/shop?category=c1", "/en-sg/shop/accessory"],
    ["an address opened directly", "/en-sg/blog?label=Pillow%20Guide", "/en-sg/blog?label=Pillow+Guide"],
  ])("shows for %s", (_name, to, shown) => {
    expect(changesFilterOnly(place(to), place(shown))).toBe(false);
  });
});
