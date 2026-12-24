// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { settle, until } from "@/components/block-editor/__tests__/dom";
import { HomeFittingTermsProvider } from "@/hooks/use-home-fitting-copy";
import { ServiceCopyProvider } from "@/hooks/use-service-copy";
import { DEFAULT_HOME_FITTING_TERMS } from "@/lib/home-fitting/terms";
import { enUS } from "@/lib/i18n/messages/en-US";
import { I18nMessagesProvider } from "@/lib/i18n/messages/provider";
import { PAGE_FAQ_DEFAULTS } from "@/lib/page-faq/defaults";
import { DEFAULT_SERVICE_COPY_VALUES } from "@/lib/pricing/service-copy";

vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, prefetch: () => {} }),
}));

const { LearnMoreSlideIn } = await import("../learn-more-slide-in");

let root: Root | null = null;
afterEach(async () => {
  act(() => root?.unmount());
  await settle();
  document.body.innerHTML = "";
});

it("shows the sections, the FAQ with its fee filled in, and the booking link", async () => {
  const items = PAGE_FAQ_DEFAULTS.find((d) => d.surfaceKey === "home-fitting")!.items.map(({ slug, content }) => ({
    id: slug,
    slug,
    ...content["en-US"],
  }));
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <I18nMessagesProvider locale="en-US" messages={enUS}>
        <ServiceCopyProvider values={DEFAULT_SERVICE_COPY_VALUES}>
          <HomeFittingTermsProvider terms={{ ...DEFAULT_HOME_FITTING_TERMS, fee: 80 }}>
            <LearnMoreSlideIn page="home-fitting" faq={{ title: "Home fitting FAQs", items }} />
          </HomeFittingTermsProvider>
        </ServiceCopyProvider>
      </I18nMessagesProvider>,
    ),
  );
  await act(async () => host.querySelector("a")!.click());

  const sheet = await until(() => document.querySelector('[role="dialog"]'));
  expect(sheet.textContent).toContain("Mpillow home fitting");
  expect(sheet.textContent).toContain("Why your own bed matters");
  expect(sheet.textContent).toContain("How much does it cost?");
  expect(sheet.textContent!.match(/The home visit fee is \$80\./g)).toHaveLength(2);
  expect(sheet.textContent).not.toMatch(/\{\w+\}/);
  expect(sheet.querySelector('a[href="/en-sg/appointments?type=customisation&visit=home"]')).not.toBeNull();
});
