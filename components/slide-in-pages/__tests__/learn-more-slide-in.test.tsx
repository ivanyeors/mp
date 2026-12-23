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

const { LearnMoreSlideIn } = await import("../learn-more-slide-in");

const Basic: Sheet = ({ open }) => (open ? <div role="dialog">basic</div> : null);
const Premium: Sheet = ({ open }) => (open ? <div role="dialog">premium</div> : null);

function slow() {
  let finish!: (sheet: Sheet) => void;
  const promise = new Promise<Sheet>((resolve) => {
    finish = resolve;
  });
  return { promise, finish };
}

let root: Root;
type Jsdom = { virtualConsole: { on: (e: string, f: (error: Error) => void) => void; off: (e: string, f: (error: Error) => void) => void } };
const { virtualConsole } = (globalThis as unknown as { jsdom: Jsdom }).jsdom;
let attemptsToNavigate: string[] = [];
const record = (error: Error) => void attemptsToNavigate.push(error.message);
beforeEach(async () => {
  load.basic = () => Basic;
  load.premium = () => Premium;
  attemptsToNavigate = [];
  virtualConsole.on("jsdomError", record);
  vi.stubGlobal("IntersectionObserver", class NothingIsEverNear { observe() {} disconnect() {} });
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root.render(
      <I18nMessagesProvider locale="en-US" messages={enUS}>
        <LearnMoreSlideIn page="basic-mpillow" />
        <LearnMoreSlideIn page="premium-mpillow" />
        <button type="button">Customise</button>
      </I18nMessagesProvider>,
    ),
  );
});
afterEach(async () => {
  act(() => root.unmount());
  await settle();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  virtualConsole.off("jsdomError", record);
});

const link = (path: string) => document.querySelector<HTMLAnchorElement>(`a[href$="${path}"]`)!;
const tap = (el: HTMLElement) => act(async () => el.click());
const dialogs = () => [...document.querySelectorAll('[role="dialog"]')].map((el) => el.textContent);
const navigated = () => attemptsToNavigate.some((message) => /navigation/i.test(message));

describe("a popup that cannot be fetched", () => {
  it("would be caught here if it left the page", async () => {
    const plain = document.createElement("a");
    plain.href = "/mpillow-basic";
    document.body.append(plain);
    plain.click();
    await settle(20);
    expect(navigated()).toBe(true);
  });

  it("leaves the visitor on the page, and the next tap tries again", async () => {
    load.basic = () => {
      throw new Error("ChunkLoadError");
    };
    await tap(link("/mpillow-basic"));
    await settle(20);
    expect(dialogs()).toEqual([]);
    expect(navigated()).toBe(false);

    load.basic = () => Basic;
    await settle(20);
    expect(dialogs()).toEqual([]);
    await tap(link("/mpillow-basic"));
    await until(() => dialogs().length || null);
    expect(dialogs()).toEqual(["basic"]);
  });
});

describe("a popup that arrives late", () => {
  it("opens if the visitor is still waiting for it", async () => {
    const pending = slow();
    load.basic = () => pending.promise;
    await tap(link("/mpillow-basic"));
    expect(dialogs()).toEqual([]);
    await act(async () => pending.finish(Basic));
    await until(() => dialogs().length || null);
    expect(dialogs()).toEqual(["basic"]);
  });

  it.each([
    ["first", ["basic", "premium"]],
    ["last", ["premium", "basic"]],
  ])("of two tapped, only the last tapped opens (the %s tapped arrives first)", async (_name, order) => {
    const pending = { basic: slow(), premium: slow() };
    load.basic = () => pending.basic.promise;
    load.premium = () => pending.premium.promise;
    await tap(link("/mpillow-basic"));
    await tap(link("/mpillow-premium"));
    for (const which of order) {
      await act(async () => (which === "basic" ? pending.basic.finish(Basic) : pending.premium.finish(Premium)));
      await settle(20);
    }
    expect(dialogs()).toEqual(["premium"]);
  });

  it("opens once when its own link is tapped twice", async () => {
    const pending = slow();
    load.basic = () => pending.promise;
    await tap(link("/mpillow-basic"));
    await tap(link("/mpillow-basic"));
    await act(async () => pending.finish(Basic));
    await until(() => dialogs().length || null);
    expect(dialogs()).toEqual(["basic"]);
  });

  it("stays shut once the visitor has pressed something else", async () => {
    const pending = slow();
    load.basic = () => pending.promise;
    await tap(link("/mpillow-basic"));
    await tap(document.querySelector("button")!);
    await act(async () => pending.finish(Basic));
    await settle(20);
    expect(dialogs()).toEqual([]);
  });

  it("stays shut once its link has been scrolled off the screen", async () => {
    const pending = slow();
    load.basic = () => pending.promise;
    await tap(link("/mpillow-basic"));
    link("/mpillow-basic").getBoundingClientRect = () => new DOMRect(0, -900, 100, 40);
    await act(async () => pending.finish(Basic));
    await settle(20);
    expect(dialogs()).toEqual([]);
  });
});
