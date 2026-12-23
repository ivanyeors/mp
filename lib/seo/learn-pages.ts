import type { Metadata } from "next";
import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { buildPageMetadata } from "@/lib/seo/metadata";
import type { PageMeta } from "@/lib/seo/page-meta";
import { SLIDE_IN_PAGES, type SlideInPageKey } from "@/lib/slide-in-pages/pages";

export type LearnPageKey = Exclude<SlideInPageKey, "cervical-neck-support">;

export type LearnPageMeta = PageMeta & { h1: string; crumb: string };

export const LEARN_PAGE_KEYS = [
  "basic-mpillow",
  "premium-mpillow",
  "mbolster",
  "size-matters",
  "home-fitting",
  "ambassadors",
] as const satisfies readonly LearnPageKey[];

export function publicLearnPageKeys({ homeVisitsOn }: { homeVisitsOn: boolean }): readonly LearnPageKey[] {
  return homeVisitsOn ? LEARN_PAGE_KEYS : LEARN_PAGE_KEYS.filter((key) => key !== "home-fitting");
}

export const LEARN_PAGE_META: Record<LearnPageKey, Record<Locale, LearnPageMeta>> = {
  "basic-mpillow": {
    "en-US": {
      title: "Mpillow Basic: a cervical pillow in your size",
      description:
        "Mpillow Basic is a washable, modular cervical pillow in five sizes, chosen by your shoulder length. See its firmness, size chart and what comes in the bag.",
      h1: "Mpillow Basic cervical pillow",
      crumb: "Mpillow Basic",
    },
    "zh-CN": {
      title: "Mpillow Basic：按您的尺寸选择的颈椎枕",
      description:
        "Mpillow Basic 是一款可水洗的模块化颈椎枕，共有五个尺寸，按您的肩宽选择合适的高度，仰睡与侧睡都能获得承托。本页介绍它的软硬度、尺寸表与包装内容，以及如何测量肩宽。新加坡本地与海外顾客都可以在线完成定制，之后也可以回到门店调整。",
      h1: "Mpillow Basic 颈椎枕",
      crumb: "Mpillow Basic",
    },
  },
  "premium-mpillow": {
    "en-US": {
      title: "Mpillow Premium: a cervical pillow fitted to you",
      description:
        "Mpillow Premium is a cervical pillow measured to your shoulders, neck and head, fitted in our Singapore store or online from overseas. See what you get.",
      h1: "Mpillow Premium cervical pillow",
      crumb: "Mpillow Premium",
    },
    "zh-CN": {
      title: "Mpillow Premium：为您量身定制的颈椎枕",
      description:
        "Mpillow Premium 是按您的肩部、颈部与头部尺寸量身定制的颈椎枕。在新加坡，我们在门店为您试配，可现场试躺直到满意；海外顾客可在线提交测量数据。本页介绍它的功能、价格范围、包装内容，以及我们的调整服务与十年保修承诺。",
      h1: "Mpillow Premium 颈椎枕",
      crumb: "Mpillow Premium",
    },
  },
  mbolster: {
    "en-US": {
      title: "Mbolster: adjustable, washable bolster by height",
      description:
        "Mbolster is an adjustable, fully washable bolster for side sleepers, in three sizes chosen by height, including one for children. See what is included.",
      h1: "Mbolster adjustable bolster",
      crumb: "Mbolster",
    },
    "zh-CN": {
      title: "Mbolster：按身高选择、可调节可水洗的抱枕",
      description:
        "Mbolster 是一款可调节软硬、可整只水洗的侧睡抱枕，采用与 Mpillow 相同的模块化填充。按身高分为三个尺寸，其中小号适合儿童，全家人都能找到合适的一款。本页介绍尺寸选择、包装内容与填充数量，并可在线定制您的 Mbolster。",
      h1: "Mbolster 可调节抱枕",
      crumb: "Mbolster",
    },
  },
  "size-matters": {
    "en-US": {
      title: "Pillow size guide: what height do you need?",
      description:
        "Your shoulder length sets your pillow height. See the four measurements Mpillow takes and how they shape a cervical pillow for back and side sleeping.",
      h1: "Why pillow size matters",
      crumb: "Pillow size guide",
    },
    "zh-CN": {
      title: "枕头尺寸指南：您需要多高的枕头？",
      description:
        "您的肩宽决定枕头的高度。了解 Mpillow 量身时测量的四项数据：肩宽、颈长、颈深与头深，以及它们如何为仰睡和侧睡调整颈椎枕的高度与轮廓，让头、颈与脊柱整夜保持在一条线上。我们用四年时间，为圆头或扁头、长颈或短颈等不同体型开发出五十多种配置。",
      h1: "为什么枕头尺寸很重要",
      crumb: "枕头尺寸指南",
    },
  },
  "home-fitting": {
    "en-US": {
      title: "Home pillow fitting in Singapore",
      description:
        "Our team comes to your home in Singapore, measures you and fits your Mpillow on the bed you sleep on. See how a visit works, what it costs and how to book.",
      h1: "Mpillow home fitting in Singapore",
      crumb: "Home fitting",
    },
    "zh-CN": {
      title: "新加坡上门枕头定制",
      description:
        "Mpillow 团队上门为您量身，并在您每晚睡的床上现场调好枕头。本页介绍上门定制的流程、适合哪些人、我们会带什么、您需要准备什么，以及收费方式与服务范围。服务覆盖新加坡全岛，一次最多可为四人定制，费用在上门当天当面支付，预约时无需付款。",
      h1: "Mpillow 新加坡上门定制",
      crumb: "上门定制",
    },
  },
  ambassadors: {
    "en-US": {
      title: "Mpillow ambassadors: one pillow, every build",
      description:
        "See how Mpillow fitted custom pillows for bodybuilder Skyjin and Piggie, two different builds, and why how you stand shapes how you should sleep.",
      h1: "Mpillow ambassadors: a pillow fitted to every build",
      crumb: "Ambassadors",
    },
    "zh-CN": {
      title: "Mpillow 品牌大使：一款枕头，适合各种体型",
      description:
        "看看 Mpillow 如何为健美运动员 Skyjin 与 Piggie 定制枕头。两人体型不同，枕头按各自的身形调整，侧睡和仰睡时都贴合。了解为什么站姿如何，睡姿亦然，以及 Mpillow 如何适合各种体型，并观看 Skyjin 的推荐视频。",
      h1: "Mpillow 品牌大使：为每种体型调整的枕头",
      crumb: "品牌大使",
    },
  },
};

export function learnPagePath(key: LearnPageKey): string {
  return SLIDE_IN_PAGES[key].path;
}

export function learnPageMeta(key: LearnPageKey, lang: string): LearnPageMeta {
  return LEARN_PAGE_META[key][isSupportedLocale(lang) ? lang : DEFAULT_LOCALE];
}

export function brandedTitle(title: string): Metadata["title"] {
  return /^Mpillow\b/.test(title) ? { absolute: title } : title;
}

export function learnPageMetadata(key: LearnPageKey, lang: string): Metadata {
  const meta = learnPageMeta(key, lang);
  return {
    ...buildPageMetadata({ title: meta.title, description: meta.description, path: learnPagePath(key), lang }),
    title: brandedTitle(meta.title),
  };
}

export const LEARN_PAGE_LABELS: Record<Locale, { customiseMpillow: string; viewAllFaqs: string }> = {
  "en-US": { customiseMpillow: "Customise your Mpillow", viewAllFaqs: "View all FAQs" },
  "zh-CN": { customiseMpillow: "定制您的 Mpillow", viewAllFaqs: "查看全部常见问题" },
};
