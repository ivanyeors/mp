import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { settle } from "@/components/block-editor/__tests__/dom";

let root: Root | null = null;

export async function mount(node: ReactNode) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(node));
  await settle(20);
}

export async function unmount() {
  act(() => root?.unmount());
  root = null;
  await settle();
  document.body.innerHTML = "";
}

export function json(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
  );
}

export const cards = () => [...document.querySelectorAll<HTMLLIElement>('ul[aria-label="Media files"] > li')];

export const card = (name: string) =>
  cards().find((li) => li.querySelector("button")?.textContent?.includes(name)) ?? null;

export const cardButton = (name: string) => card(name)?.querySelector<HTMLButtonElement>(":scope > button") ?? null;

export const badge = (name: string) => card(name)?.querySelector('[data-slot="uses-badge"]')?.textContent ?? null;

export const byLabel = <T extends HTMLElement = HTMLElement>(label: string) =>
  document.querySelector<T>(`[aria-label="${label}"]`);

export const buttonByText = (text: string, scope: ParentNode = document) =>
  [...scope.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === text) ?? null;

export const menuItem = (text: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((m) => m.textContent?.trim() === text) ?? null;

export function press(el: Element, key: string) {
  act(() => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
}

export function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

export function accessibleName(el: Element): string {
  const labelledBy = el.getAttribute("aria-labelledby");
  if (labelledBy) {
    return labelledBy
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ")
      .trim();
  }
  return (el.getAttribute("aria-label") ?? el.textContent ?? "").trim();
}
