// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ pathname: "/en-sg/faq" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

const { FailedPartNotice } = await import("../failed-part-notice");
const { failedPart, reportFailedPart } = await import("@/lib/failed-part");
const { openWhenLoaded } = await import("@/lib/open-when-loaded");
const { persistently } = await import("@/lib/persistent-load");

let root: Root;
let host: HTMLElement;
let opener: HTMLElement;
const gone = persistently(() => Promise.reject(new Error("gone")));
const goTo = async (pathname: string) => {
  nav.pathname = pathname;
  history.replaceState(null, "", pathname);
  await act(async () => root.render(<FailedPartNotice />));
};
const askOn = async (pathname: string) => {
  await goTo(pathname);
  opener.focus();
  await act(async () => openWhenLoaded([gone], () => undefined));
};
const notice = () => document.querySelector<HTMLElement>("[role=alert]");
const buttons = () => [...(notice()?.querySelectorAll("button") ?? [])];
const escape = async (target: EventTarget) => {
  const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  await act(async () => void target.dispatchEvent(event));
};

const cssOfFlex = document.head.appendChild(document.createElement("style"));
cssOfFlex.textContent = ".flex { display: flex }";

beforeEach(() => {
  opener = document.body.appendChild(document.createElement("button"));
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => failedPart.dismiss());
  await act(async () => root.unmount());
  document.body.innerHTML = "";
});

it.each([
  ["/en-sg/faq", "didn't load", ["Reload page", "Close"]],
  ["/zh-sg/faq", "没有加载成功", ["重新加载", "关闭"]],
])("on %s says it in that language, with a way to reload", async (pathname, words, names) => {
  await askOn(pathname);
  expect(notice()!.textContent).toContain(words);
  expect(buttons().map((el) => el.textContent)).toEqual(names);
});

it.each([
  ["/en-sg/shop", /in your cart/, /again/i],
  ["/zh-sg/shop", /已加入购物车/, /重试|再/],
])("on %s says that an added item is in the cart, and never to add it again", async (pathname, says, never) => {
  await goTo(pathname);
  await act(async () => reportFailedPart([gone], "inCart"));
  expect(notice()!.textContent).toMatch(says);
  expect(notice()!.textContent).not.toMatch(never);
});

it("takes the focus, and gives it back when closed by button or by Escape", async () => {
  for (const close of [async () => act(async () => buttons()[1]!.click()), async () => escape(document.activeElement!)]) {
    await askOn("/en-sg/faq");
    expect(document.activeElement).toBe(notice());
    await close();
    expect(notice()).toBeNull();
    expect(document.activeElement).toBe(opener);
  }
});

it("does not take the focus for a part that nobody pressed for", async () => {
  await goTo("/en-sg/faq");
  opener.focus();
  await act(async () => reportFailedPart([gone], "late"));
  expect(notice()).not.toBeNull();
  expect(document.activeElement).toBe(opener);
});

it("is cleared by another page, and does not come back with the first", async () => {
  await askOn("/en-sg/faq");
  await goTo("/en-sg/shop");
  expect(failedPart.current()).toBeNull();
  await goTo("/en-sg/faq");
  expect(notice()).toBeNull();
});

it("sits in the open dialog, which hears neither its presses, its focus nor its Escape", async () => {
  const dialog = document.body.appendChild(document.createElement("div"));
  dialog.setAttribute("role", "dialog");
  dialog.dataset.state = "open";
  const heard = vi.fn();
  for (const type of ["pointerdown", "focusin"]) document.addEventListener(type, heard);
  document.addEventListener("keydown", heard, true);
  await goTo("/en-sg/faq");
  await act(async () => reportFailedPart([gone], "asked"));
  expect(dialog.contains(notice())).toBe(true);
  buttons()[0]!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  buttons()[0]!.focus();
  await escape(notice()!);
  expect(notice()).toBeNull();
  expect(heard).not.toHaveBeenCalled();
  for (const type of ["pointerdown", "focusin"]) document.removeEventListener(type, heard);
  document.removeEventListener("keydown", heard, true);
});

it("leaves Escape alone once the dialog it sat in is gone", async () => {
  const dialog = document.body.appendChild(document.createElement("div"));
  dialog.setAttribute("role", "dialog");
  dialog.dataset.state = "open";
  await goTo("/en-sg/faq");
  await act(async () => reportFailedPart([gone], "asked"));
  dialog.remove();
  const heard = vi.fn();
  opener.addEventListener("keydown", heard);
  await escape(opener);
  expect(heard).toHaveBeenCalledOnce();
  expect(failedPart.current()).toBeNull();
});

it("leaves the first Escape to a menu opened after it", async () => {
  await askOn("/en-sg/faq");
  const menu = document.body.appendChild(document.createElement("div"));
  menu.setAttribute("role", "menu");
  menu.dataset.state = "open";
  menu.tabIndex = -1;
  menu.focus();
  const heard = vi.fn();
  menu.addEventListener("keydown", heard);
  await escape(menu);
  expect(heard).toHaveBeenCalledOnce();
  expect(notice()).not.toBeNull();
  menu.remove();
  await escape(document.body);
  expect(notice()).toBeNull();
});
