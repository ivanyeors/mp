import type { Locale } from "@/lib/i18n/locales";

export const COUNTRY_OPEN_LABEL: Record<Locale, string> = {
  "en-US": "Country and language",
  "zh-CN": "国家和语言",
};

export const FAILED_PART: Record<Locale, Record<"asked" | "inCart" | "reload" | "close", string>> = {
  "en-US": {
    asked: "This part of the page didn't load. Try again, or reload the page.",
    inCart: "The item is in your cart, but the cart couldn't be shown.",
    reload: "Reload page",
    close: "Close",
  },
  "zh-CN": {
    asked: "页面的这一部分没有加载成功。请重试，或重新加载页面。",
    inCart: "商品已加入购物车，但购物车没能显示出来。",
    reload: "重新加载",
    close: "关闭",
  },
};
