import type { Locale } from "@/lib/i18n/locales";

export const COUNTRY_OPEN_LABEL: Record<Locale, string> = {
  "en-US": "Country and language",
  "zh-CN": "国家和语言",
};

export const FAILED_PART: Record<Locale, { message: string; reload: string; close: string }> = {
  "en-US": {
    message: "This part of the page didn't load. Try again, or reload the page.",
    reload: "Reload page",
    close: "Close",
  },
  "zh-CN": {
    message: "页面的这一部分没有加载成功。请重试，或重新加载页面。",
    reload: "重新加载",
    close: "关闭",
  },
};
