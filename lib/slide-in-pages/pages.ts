import type { Messages } from "@/lib/i18n/messages/types";
import type { ProductSlideSectionConfig } from "@/lib/product-slide-sections/section-config";
import { ambassadorsSlideSections } from "@/lib/product-slide-sections/configs/ambassadors";
import { basicMpillowSlideSections } from "@/lib/product-slide-sections/configs/basic-mpillow";
import { cervicalNeckSupportSlideSections } from "@/lib/product-slide-sections/configs/cervical-neck-support";
import { homeFittingSlideSections } from "@/lib/product-slide-sections/configs/home-fitting";
import { mbolsterSlideSections } from "@/lib/product-slide-sections/configs/mbolster";
import { premiumMpillowSlideSections } from "@/lib/product-slide-sections/configs/premium-mpillow";
import { sizeMattersSlideSections } from "@/lib/product-slide-sections/configs/size-matters";

export const SLIDE_IN_PAGE_KEYS = [
  "size-matters",
  "ambassadors",
  "basic-mpillow",
  "premium-mpillow",
  "cervical-neck-support",
  "mbolster",
  "home-fitting",
] as const;

export type SlideInPageKey = (typeof SLIDE_IN_PAGE_KEYS)[number];

type SlideMessagesKey = keyof Messages["slides"];

export interface SlideInPageDef {
  key: SlideInPageKey;
  label: string;
  path: string;
  openedFrom: string;
  messagesKey: SlideMessagesKey;
  auxMessagesKey?: SlideMessagesKey;
  usesCommonMessages?: boolean;
  bodyClassName: string;
  sections: readonly ProductSlideSectionConfig[];
}

export const SLIDE_IN_PAGES: Record<SlideInPageKey, SlideInPageDef> = {
  "size-matters": {
    key: "size-matters",
    label: "Size Matters",
    path: "/guides/pillow-size",
    openedFrom: "Size Matters section → Learn more",
    messagesKey: "sizeMatters",
    bodyClassName: "pb-20",
    sections: sizeMattersSlideSections,
  },
  ambassadors: {
    key: "ambassadors",
    label: "Ambassadors",
    path: "/ambassadors",
    openedFrom: "Ambassadors section → Learn how",
    messagesKey: "ambassadors",
    bodyClassName: "pb-20",
    sections: ambassadorsSlideSections,
  },
  "basic-mpillow": {
    key: "basic-mpillow",
    label: "Basic Mpillow",
    path: "/mpillow-basic",
    openedFrom: "Pick your Mpillow → Basic → Learn more",
    messagesKey: "basicMpillow",
    bodyClassName: "space-y-10 pb-20",
    sections: basicMpillowSlideSections,
  },
  "premium-mpillow": {
    key: "premium-mpillow",
    label: "Premium Mpillow",
    path: "/mpillow-premium",
    openedFrom: "Pick your Mpillow → Premium → Learn more",
    messagesKey: "premiumMpillow",
    auxMessagesKey: "basicMpillow",
    usesCommonMessages: true,
    bodyClassName: "space-y-10 pb-20",
    sections: premiumMpillowSlideSections,
  },
  "cervical-neck-support": {
    key: "cervical-neck-support",
    label: "Cervical Neck Support",
    path: "/mpillow-premium",
    openedFrom: "Neck pains section and Premium Mpillow → Learn more",
    messagesKey: "cervicalNeckSupport",
    bodyClassName: "space-y-10 pb-20",
    sections: cervicalNeckSupportSlideSections,
  },
  mbolster: {
    key: "mbolster",
    label: "Mbolster",
    path: "/bolster",
    openedFrom: "Mbolster section → Learn more",
    messagesKey: "mbolster",
    usesCommonMessages: true,
    bodyClassName: "pb-20",
    sections: mbolsterSlideSections,
  },
  "home-fitting": {
    key: "home-fitting",
    label: "Home fitting",
    path: "/home-fitting",
    openedFrom: "Home fitting section → Learn more",
    messagesKey: "homeFitting",
    bodyClassName: "pb-20",
    sections: homeFittingSlideSections,
  },
};

export function isSlideInPageKey(value: string): value is SlideInPageKey {
  return (SLIDE_IN_PAGE_KEYS as readonly string[]).includes(value);
}

export function slideMessages(m: Messages, page: SlideInPageKey): Record<string, unknown> {
  return m.slides[SLIDE_IN_PAGES[page].messagesKey] as unknown as Record<string, unknown>;
}

export function slideAuxMessages(m: Messages, page: SlideInPageKey): Record<string, unknown> | undefined {
  const key = SLIDE_IN_PAGES[page].auxMessagesKey;
  return key ? (m.slides[key] as unknown as Record<string, unknown>) : undefined;
}

export function slideInPageForProduct(slug: string): SlideInPageKey | null {
  return SLIDE_IN_PAGE_KEYS.find((key) => SLIDE_IN_PAGES[key].path === `/shop/${slug}`) ?? null;
}
