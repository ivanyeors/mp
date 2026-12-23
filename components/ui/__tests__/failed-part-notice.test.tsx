// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ pathname: "/en-sg/faq" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

const { FailedPartNotice } = await import("../failed-part-notice");
const { failedPart, openWhenLoaded } = await import("@/lib/open-when-loaded");
const { persistently } = await import("@/lib/persistent-load");

let root: Root;
let host: HTMLElement;
const askOn = async (pathname: string) => {
  nav.pathname = pathname;
  history.replaceState(null, "", pathname);
  await act(async () => root.render(<FailedPartNotice />));
  await act(async () => openWhenLoaded([persistently(() => Promise.reject(new Error("gone")))], () => undefined));
};
const buttons = () => [...host.querySelectorAll("button")].map((el) => el.textContent);

beforeEach(() => {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => failedPart.dismiss());
  await act(async () => root.unmount());
  host.remove();
});

it.each([
  ["/en-sg/faq", "didn't load", ["Reload page", "Close"]],
  ["/zh-sg/faq", "没有加载成功", ["重新加载", "关闭"]],
])("on %s says it in that language, with a way to reload", async (pathname, words, names) => {
  await askOn(pathname);
  expect(host.textContent).toContain(words);
  expect(buttons()).toEqual(names);
  expect(host.querySelector("[aria-live=assertive]")).not.toBeNull();
});

it("goes when closed, and on another page", async () => {
  await askOn("/en-sg/faq");
  nav.pathname = "/en-sg/shop";
  await act(async () => root.render(<FailedPartNotice />));
  expect(buttons()).toEqual([]);
  await askOn("/en-sg/faq");
  await act(async () => host.querySelectorAll("button")[1]!.click());
  expect(buttons()).toEqual([]);
});
