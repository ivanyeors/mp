// @vitest-environment jsdom
import { act, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { settle, until } from "@/components/block-editor/__tests__/dom";
import type { ControlledSheetProps } from "@/components/slide-in-pages/controlled-sheet";
import { I18nMessagesProvider } from "@/lib/i18n/messages/provider";
import { enUS } from "@/lib/i18n/messages/en-US";

vi.mock("next/navigation", () => ({ usePathname: () => "/en-sg" }));

type Sheet = ComponentType<ControlledSheetProps>;
const load = vi.hoisted(() => ({ basic: (): unknown => null, premium: (): unknown => null }));
vi.mock("../basic-mpillow-learn-more-slide-in", () => ({
  get BasicMpillowLearnMoreSheet() {
    return load.basic();
  },
}));
vi.mock("../premium-learn-more-dialog", () => ({
  get PremiumLearnMoreSheet() {
    return load.premium();
  },
}));

const Basic: Sheet = ({ open }) => (open ? <div role="dialog">basic</div> : null);
const Premium: Sheet = ({ open }) => (open ? <div role="dialog">premium</div> : null);

let root: Root;
beforeEach(async () => {
  vi.resetModules();
  const { LearnMoreSlideIn } = await import("../learn-more-slide-in");
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root.render(
      <I18nMessagesProvider locale="en-US" messages={enUS}>
        <LearnMoreSlideIn page="basic-mpillow" />
        <LearnMoreSlideIn page="premium-mpillow" />
      </I18nMessagesProvider>,
    ),
  );
});
afterEach(async () => {
  act(() => root.unmount());
  await settle();
  document.body.innerHTML = "";
});

const press = (path: string) =>
  act(async () => document.querySelector<HTMLAnchorElement>(`a[href$="${path}"]`)!.click());
const dialogs = () => [...document.querySelectorAll('[role="dialog"]')].map((el) => el.textContent);

describe("Learn more opens its popup through the shared rule for parts that load late", () => {
  it("says so when the popup cannot be fetched, and opens it on the next press", async () => {
    const { failedPart: shown } = await import("@/lib/failed-part");
    load.basic = () => {
      throw new Error("ChunkLoadError");
    };
    await press("/mpillow-basic");
    await until(() => shown.current());
    expect(dialogs()).toEqual([]);
    expect(shown.current()?.text).toBe("asked");

    load.basic = () => Basic;
    await press("/mpillow-basic");
    await until(() => dialogs().length || null);
    expect(dialogs()).toEqual(["basic"]);
    expect(shown.current()).toBeNull();
  });

  it("opens only the last of two pressed while both are on their way", async () => {
    let basicArrives!: (sheet: Sheet) => void;
    let premiumArrives!: (sheet: Sheet) => void;
    const basic = new Promise<Sheet>((resolve) => (basicArrives = resolve));
    const premium = new Promise<Sheet>((resolve) => (premiumArrives = resolve));
    load.basic = () => basic;
    load.premium = () => premium;
    await press("/mpillow-basic");
    await press("/mpillow-premium");
    await act(async () => premiumArrives(Premium));
    await act(async () => basicArrives(Basic));
    await until(() => dialogs().length || null);
    await settle(20);
    expect(dialogs()).toEqual(["premium"]);
  });
});
