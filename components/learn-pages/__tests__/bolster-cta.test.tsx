import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";

import { getMessages } from "@/lib/i18n/messages";
import { I18nMessagesProvider } from "@/lib/i18n/messages/provider";
import { DEFAULT_SERVICE_COPY_VALUES } from "@/lib/pricing/service-copy";

const route = vi.hoisted(() => ({ pathname: "/en-sg/bolster" }));

vi.mock("next/navigation", () => ({
  usePathname: () => route.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => ({}) }));
vi.mock("@/lib/pricing/service-copy", async (actual) => ({
  ...(await actual<typeof import("@/lib/pricing/service-copy")>()),
  loadServiceCopyValues: async () => DEFAULT_SERVICE_COPY_VALUES,
}));

const { default: MbolsterPage } = await import("@/app/[lang]/bolster/page");
const { LearnPage } = await import("@/components/learn-pages/learn-page");

type LearnPageProps = Parameters<typeof LearnPage>[0];

async function bolsterHtml(lang: "en-sg" | "zh-sg") {
  route.pathname = `/${lang}/bolster`;
  const page = await MbolsterPage({ params: Promise.resolve({ lang: lang === "zh-sg" ? "zh-CN" : "en-US" }) });
  const props = page.props as LearnPageProps;
  return renderToString(
    <I18nMessagesProvider locale={props.locale} messages={getMessages(props.locale)}>
      {await LearnPage(props)}
    </I18nMessagesProvider>,
  );
}

const anchors = (html: string) =>
  [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map(([, attrs, inner]) => ({
    href: /href="([^"]*)"/.exec(attrs)?.[1],
    text: inner.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").trim(),
  }));
const buttonTexts = (html: string) =>
  [...html.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)].map(([, inner]) => inner.replace(/<[^>]+>/g, "").trim());

describe.each([
  { lang: "en-sg" as const, label: "Customise Mbolster", productWords: /Customise|Add to cart|Buy|Shop/i },
  { lang: "zh-sg" as const, label: "定制 Mbolster", productWords: /定制|购物车|购买/ },
])("Bolster page in $lang", ({ lang, label, productWords }) => {
  it("sends every product call to action to the Mbolster configurator as a real link", async () => {
    const html = await bolsterHtml(lang);
    const config = `/${lang}/mbolster-config`;
    const customise = anchors(html).filter((a) => a.text === label);
    expect(customise.length).toBeGreaterThanOrEqual(3);
    for (const a of customise) expect(a.href).toBe(config);
    for (const a of anchors(html).filter((x) => x.href === config)) {
      expect([label, lang === "en-sg" ? "here" : "这里"]).toContain(a.text);
    }
  });

  it("has no product button without an href and no old labels", async () => {
    const html = await bolsterHtml(lang);
    expect(buttonTexts(html).filter((t) => productWords.test(t))).toEqual([]);
    for (const a of anchors(html)) expect(a.href, a.text).toBeTruthy();
    expect(html).not.toContain("Customise now");
    expect(html).not.toContain("Add to cart");
    expect(html).not.toMatch(/href="\/(en-sg|zh-sg)\/shop\/mbolster/);
  });
});
