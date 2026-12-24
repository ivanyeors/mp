// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { settle, until } from "@/components/block-editor/__tests__/dom";
import { I18nMessagesProvider } from "@/lib/i18n/messages/provider";
import { enUS } from "@/lib/i18n/messages/en-US";
import { zhCN } from "@/lib/i18n/messages/zh-CN";
import type { Messages } from "@/lib/i18n/messages/types";
import type { Locale } from "@/lib/i18n/locales";
import { SLIDE_IN_PAGES, type SlideInPageKey } from "@/lib/slide-in-pages/pages";

const nav = vi.hoisted(() => ({ pathname: "/en-sg" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, prefetch: () => {} }),
}));
vi.mock("@/components/slide-in-pages/slide-in-sections", () => ({
  useSlideInHeader: () => ({ title: "Sheet title", description: "Sheet description" }),
  SlideInPageSections: () => <p>Sections</p>,
}));

const { LearnMoreSlideIn } = await import("../learn-more-slide-in");
const { BasicMpillowLearnMoreSheet } = await import("../basic-mpillow-learn-more-slide-in");
const { PremiumLearnMoreSheet } = await import("../premium-learn-more-dialog");
const { MbolsterLearnMoreSlideIn } = await import("../mbolster-learn-more-slide-in");
const { CervicalNeckSupportLearnMoreCta } = await import("../cervical-neck-support-learn-more-cta");
const { CervicalNeckSupportSheet } = await import("../cervical-neck-support");

let root: Root | null = null;
afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  await settle();
  document.body.innerHTML = "";
});

const MESSAGES: Record<Locale, Messages> = { "en-US": enUS, "zh-CN": zhCN };
const SEGMENT: Record<Locale, string> = { "en-US": "en-sg", "zh-CN": "zh-sg" };

async function mount(locale: Locale, node: ReactNode) {
  nav.pathname = `/${SEGMENT[locale]}`;
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <I18nMessagesProvider locale={locale} messages={MESSAGES[locale]}>
        {node}
      </I18nMessagesProvider>,
    ),
  );
}

type Trigger = {
  page: SlideInPageKey;
  node: ReactNode;
  visible: (m: Messages) => string;
  destination: Record<Locale, string>;
};

const TRIGGERS: Trigger[] = [
  {
    page: "basic-mpillow",
    node: <LearnMoreSlideIn page="basic-mpillow" />,
    visible: (m) => m.slides.basicMpillow.trigger,
    destination: { "en-US": "Mpillow Basic", "zh-CN": "Mpillow Basic" },
  },
  {
    page: "premium-mpillow",
    node: <LearnMoreSlideIn page="premium-mpillow" />,
    visible: (m) => m.slides.premiumMpillow.trigger,
    destination: { "en-US": "Mpillow Premium", "zh-CN": "Mpillow Premium" },
  },
  {
    page: "mbolster",
    node: <MbolsterLearnMoreSlideIn />,
    visible: (m) => m.slides.mbolster.trigger,
    destination: { "en-US": "Mbolster", "zh-CN": "Mbolster" },
  },
  {
    page: "mbolster",
    node: <LearnMoreSlideIn page="mbolster" />,
    visible: (m) => m.slides.mbolster.trigger,
    destination: { "en-US": "Mbolster", "zh-CN": "Mbolster" },
  },
  {
    page: "size-matters",
    node: <LearnMoreSlideIn page="size-matters" />,
    visible: (m) => m.slides.sizeMatters.trigger,
    destination: { "en-US": "pillow size", "zh-CN": "枕头尺寸" },
  },
  {
    page: "ambassadors",
    node: <LearnMoreSlideIn page="ambassadors" />,
    visible: (m) => m.slides.ambassadors.trigger,
    destination: { "en-US": "ambassadors", "zh-CN": "品牌大使" },
  },
  {
    page: "home-fitting",
    node: <LearnMoreSlideIn page="home-fitting" faq={null} />,
    visible: (m) => m.slides.homeFitting.trigger,
    destination: { "en-US": "home fitting", "zh-CN": "上门定制" },
  },
  {
    page: "cervical-neck-support",
    node: (
      <>
        <CervicalNeckSupportLearnMoreCta />
        <CervicalNeckSupportSheet />
      </>
    ),
    visible: (m) => m.common.learnMore,
    destination: { "en-US": "Cervical Neck Support", "zh-CN": "颈椎支撑垫" },
  },
];

function trigger(): HTMLAnchorElement {
  const links = document.querySelectorAll<HTMLAnchorElement>("a[href]");
  expect(links).toHaveLength(1);
  return links[0];
}

function sheetOpen(): boolean {
  return document.querySelector('[role="dialog"]') !== null;
}

async function click(el: HTMLElement, init: MouseEventInit = {}): Promise<boolean> {
  let prevented = false;
  const record = (event: Event) => {
    prevented = event.defaultPrevented;
    event.preventDefault();
  };
  document.addEventListener("click", record);
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init }));
  });
  document.removeEventListener("click", record);
  return prevented;
}

const LOCALES: Locale[] = ["en-US", "zh-CN"];
const cases = TRIGGERS.flatMap((t) => LOCALES.map((locale) => [t.page, locale, t] as const));

describe("Learn more triggers are links to the popup's own page", () => {
  it.each(cases)("%s (%s): an <a> to the locale-prefixed page path, named for its destination", async (page, locale, t) => {
    await mount(locale, t.node);
    const a = trigger();
    expect(a.getAttribute("href")).toBe(`/${SEGMENT[locale]}${SLIDE_IN_PAGES[page].path}`);
    expect(a.hasAttribute("type")).toBe(false);

    const m = MESSAGES[locale];
    const hidden = a.querySelector(".sr-only");
    expect(hidden?.textContent).toContain(t.destination[locale]);
    expect(a.textContent).toBe(`${t.visible(m)}${hidden?.textContent}`);
    expect(a.textContent?.replace(hidden?.textContent ?? "", "")).toBe(t.visible(m));
  });

  it.each(cases)("%s (%s): a plain click opens the sheet without navigating", async (_page, locale, t) => {
    await mount(locale, t.node);
    expect(sheetOpen()).toBe(false);
    const prevented = await click(trigger());
    expect(prevented).toBe(true);
    await until(() => sheetOpen() || null);
  });

  it.each(
    TRIGGERS.flatMap((t) =>
      (["ctrlKey", "metaKey", "shiftKey"] as const).map((key) => [t.page, key, t] as const),
    ),
  )("%s: a %s click follows the link and leaves the sheet shut", async (_page, key, t) => {
    await mount("en-US", t.node);
    const prevented = await click(trigger(), { [key]: true });
    expect(prevented).toBe(false);
    await settle();
    expect(sheetOpen()).toBe(false);
  });
});

describe("a popup whose code loads apart from its link", () => {
  it("says it is open, and gives the focus back to the link when it closes", async () => {
    await mount("en-US", <LearnMoreSlideIn page="ambassadors" />);
    const a = trigger();
    expect(a.getAttribute("aria-haspopup")).toBe("dialog");
    expect(a.getAttribute("aria-expanded")).toBe("false");
    await click(a);
    const dialog = await until(() => document.querySelector('[role="dialog"]'));
    expect(a.getAttribute("aria-expanded")).toBe("true");
    expect(a.getAttribute("aria-controls")).toBe(dialog.id);

    await act(async () => {
      dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await until(() => (sheetOpen() ? null : true));
    await until(() => document.activeElement === a || null);
    expect(a.getAttribute("aria-expanded")).toBe("false");
  });
});

describe("controlled sheets opened by the dock", () => {
  it("render no trigger link", async () => {
    await mount(
      "en-US",
      <>
        <BasicMpillowLearnMoreSheet open={false} onOpenChange={() => {}} />
        <PremiumLearnMoreSheet open={false} onOpenChange={() => {}} />
      </>,
    );
    expect(document.querySelectorAll("a[href]")).toHaveLength(0);
  });
});
