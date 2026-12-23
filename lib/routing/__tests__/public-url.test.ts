import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest, type NextFetchEvent } from "next/server";
import { EXPLORE_LAUNCH_AT } from "@/lib/explore/launch";
import { localeFromRequestCookie } from "@/lib/i18n/locales";

vi.mock("@/lib/supabase/middleware", () => ({ refreshSupabaseSession: vi.fn(async () => undefined) }));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => ({}) }));

const { proxy } = await import("@/proxy");

const WWW = "https://www.mpillow.com";
const event = { waitUntil: () => undefined } as unknown as NextFetchEvent;

async function hit(url: string, init: { method?: string; headers?: Record<string, string> } = {}) {
  process.env.NEXT_PUBLIC_SITE_URL = WWW;
  return proxy(new NextRequest(url, { method: init.method ?? "GET", headers: init.headers }), event);
}

const servedAs = (res: Response) => {
  const rewrite = res.headers.get("x-middleware-rewrite");
  return rewrite ? new URL(rewrite).pathname + new URL(rewrite).search : null;
};

afterEach(() => {
  delete process.env.NEXT_PUBLIC_SITE_URL;
  vi.useRealTimers();
});

describe("a saved page asked with a query string", () => {
  it.each([
    ["/en-sg/shop?category=c1", "/en-US/shop/filtered?category=c1"],
    ["/zh-sg/shop?sort=price_asc&utm_source=x", "/zh-CN/shop/filtered?sort=price_asc&utm_source=x"],
    ["/en-sg/shop/slope-mattress?variant=v1&gclid=1", "/en-US/shop/slope-mattress/variant?variant=v1&gclid=1"],
    ["/en-sg/blog?label=Bolster", "/en-US/blog/filtered?label=Bolster"],
    ["/en-sg/appointments?type=readjustment&item=i1", "/en-US/appointments/booking?type=readjustment&item=i1"],
    ["/en-sg/faq?q=how-long-delivery", "/en-US/faq/question?q=how-long-delivery"],
  ])("%s is answered by the page made for the request", async (path, route) => {
    const res = await hit(`${WWW}${path}`);
    expect(res.headers.get("location")).toBeNull();
    expect(servedAs(res)).toBe(route);
  });

  it.each([
    ["/en-sg/shop?utm_source=x&gclid=1", "/en-US/shop?utm_source=x&gclid=1"],
    ["/en-sg/shop/slope-mattress?gclid=1", "/en-US/shop/slope-mattress?gclid=1"],
    ["/en-sg/blog?utm_campaign=q", "/en-US/blog?utm_campaign=q"],
    ["/en-sg/faq?fbclid=1", "/en-US/faq?fbclid=1"],
  ])("%s stays on the saved page", async (path, route) => {
    expect(servedAs(await hit(`${WWW}${path}`))).toBe(route);
  });

  it.each(["/en-sg/shop/filtered", "/zh-sg/blog/filtered", "/en-sg/faq/question", "/en-sg/appointments/booking", "/en-sg/shop/slope-mattress/variant", "/en-sg/shop/filtered?category=c1"])(
    "%s has no address of its own: not found",
    async (path) => {
      const served = servedAs(await hit(`${WWW}${path}`));
      expect(served?.split("?")[0]).toMatch(/\/404$/);
    },
  );
});

describe("the public address of a page", () => {
  it.each([
    ["/en-sg", "/en-US"],
    ["/en-sg/shop/voucher?utm_source=x", "/en-US/shop/voucher?utm_source=x"],
    ["/zh-sg/mp-config", "/zh-CN/mp-config"],
  ])("serves %s from the %s route, with no redirect", async (path, route) => {
    const res = await hit(`${WWW}${path}`);
    expect(res.headers.get("location")).toBeNull();
    expect(servedAs(res)).toBe(route);
  });

  it.each([
    ["/en-US", "/en-sg"],
    ["/en-US/shop/voucher?a=1&utm_source=x", "/en-sg/shop/voucher?a=1&utm_source=x"],
    ["/en-us/blog", "/en-sg/blog"],
    ["/EN-US/blog", "/en-sg/blog"],
    ["/en-SG/blog", "/en-sg/blog"],
    ["/zh-CN/shop", "/zh-sg/shop"],
    ["/zh-cn", "/zh-sg"],
    ["/ZH-SG/faq", "/zh-sg/faq"],
  ])("301s the old or mis-cased %s to %s in one hop, query kept", async (path, to) => {
    const res = await hit(`${WWW}${path}`);
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe(`${WWW}${to}`);
  });

  it("answers the home page itself before the launch, for a first-time visitor and a crawler alike", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(Date.parse(EXPLORE_LAUNCH_AT) - 60_000));
    const arrivals: Record<string, string>[] = [{ "sec-fetch-site": "none" }, { "user-agent": "Googlebot/2.1 (+http://www.google.com/bot.html)" }];
    for (const headers of arrivals) {
      const res = await hit(`${WWW}/en-sg`, { headers });
      expect(res.headers.get("location")).toBeNull();
      expect(servedAs(res)).toBe("/en-US");
    }
  });

  it("keeps Explore a page of its own after the launch, where welcome points are claimed", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(Date.parse(EXPLORE_LAUNCH_AT) + 86_400_000));
    const res = await hit(`${WWW}/en-sg/explore?claim=1`);
    expect(res.headers.get("location")).toBeNull();
    expect(servedAs(res)).toBe("/en-US/explore?claim=1");
  });
});

describe("an address with no language", () => {
  it("301s the root and a known section to English, whatever the browser's language", async () => {
    for (const [path, to] of [["/", "/en-sg"], ["/shop", "/en-sg/shop"], ["/blog/some-post?x=1", "/en-sg/blog/some-post?x=1"], ["/settings/orders", "/en-sg/settings/orders"]]) {
      const res = await hit(`${WWW}${path}`, { headers: { "accept-language": "zh-CN,zh;q=0.9" } });
      expect([path, res.status, res.headers.get("location")]).toEqual([path, 301, `${WWW}${to}`]);
    }
  });

  it("follows the language a visitor chose, with a redirect no cache keeps", async () => {
    const res = await hit(`${WWW}/shop`, { headers: { cookie: "mp_lang=zh-CN" } });
    expect([res.status, res.headers.get("location"), res.headers.get("cache-control")]).toEqual([307, `${WWW}/zh-sg/shop`, "no-store"]);
  });

  it("lets no cache keep the English redirect either, since the next visit may have chosen Chinese", async () => {
    const res = await hit(`${WWW}/shop`);
    expect([res.status, res.headers.get("cache-control")]).toEqual([301, "no-store"]);
    const prefixed = await hit(`${WWW}/en-US/shop`);
    expect([prefixed.status, prefixed.headers.get("cache-control")]).toEqual([301, "max-age=3600"]);
  });

  it("gives an unknown address to the 404 page, not to a redirect", async () => {
    for (const path of ["/this-page-does-not-exist-123", "/random-xyz", "/xx-YY/shop", "/products/not-a-product", "/pages/not-a-page", "/apps/reviews"]) {
      const res = await hit(`${WWW}${path}`);
      expect([path, res.headers.get("location")]).toEqual([path, null]);
      expect(servedAs(res)).toBe("/en-US/404");
    }
  });
});

describe("one hop from another host", () => {
  it.each([
    ["https://mpillow.com/", "/en-sg"],
    ["https://custom.mpillow.com/", "/en-sg"],
    ["https://mpillow.com/en-US/shop", "/en-sg/shop"],
    ["https://custom.mpillow.com/zh-CN/blog", "/zh-sg/blog"],
    ["https://mpillow.com/pages/contact", "/en-sg/support"],
  ])("%s goes straight to %s on www", async (from, to) => {
    const res = await hit(from);
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe(`${WWW}${to}`);
  });
});

describe("a deployment host", () => {
  it("is marked noindex, and www is not", async () => {
    expect((await hit("https://mp-inv.vercel.app/en-sg/shop")).headers.get("x-robots-tag")).toBe("noindex");
    expect((await hit(`${WWW}/en-sg/shop`)).headers.get("x-robots-tag")).toBeNull();
  });
});

describe("the language a payment returns in", () => {
  const withCookie = (cookie?: string) =>
    new Request("https://www.mpillow.com/api/results/hold", cookie ? { headers: { cookie } } : undefined);

  it("is the one the visitor chose, and English without a choice", () => {
    expect(localeFromRequestCookie(withCookie("a=1; mp_lang=zh-CN; b=2"))).toBe("zh-CN");
    expect(localeFromRequestCookie(withCookie("mp_lang=en-US"))).toBe("en-US");
    expect(localeFromRequestCookie(withCookie("xmp_lang=zh-CN"))).toBe("en-US");
    expect(localeFromRequestCookie(withCookie("mp_lang=fr-FR"))).toBe("en-US");
    expect(localeFromRequestCookie(withCookie("mp_lang=%E0%A4%A"))).toBe("en-US");
    expect(localeFromRequestCookie(withCookie())).toBe("en-US");
  });
});
