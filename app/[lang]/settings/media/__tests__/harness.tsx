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
  cards().find((li) => li.querySelector('[data-slot="asset-card"]')?.textContent?.includes(name)) ?? null;

export const cardButton = (name: string) => card(name)?.querySelector<HTMLButtonElement>('[data-slot="asset-card"]') ?? null;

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

const NAMED_BY_CONTENT = new Set(["button", "link", "menuitem", "menuitemradio", "menuitemcheckbox", "tab", "option", "radio", "checkbox", "switch"]);

function role(el: Element): string {
  const explicit = el.getAttribute("role");
  if (explicit) return explicit;
  const tag = el.tagName.toLowerCase();
  if (tag === "a" && el.hasAttribute("href")) return "link";
  if (tag === "input") return (el as HTMLInputElement).type === "search" ? "searchbox" : "textbox";
  return tag;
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
  const label = el.getAttribute("aria-label")?.trim();
  if (label) return label;
  const forLabel = el.id ? [...document.querySelectorAll("label")].find((l) => l.htmlFor === el.id) : null;
  if (forLabel) return (forLabel.textContent ?? "").trim();
  return NAMED_BY_CONTENT.has(role(el)) ? (el.textContent ?? "").trim() : "";
}

export const byRole = (roleName: string, name: string) =>
  [...document.querySelectorAll(`[role="${roleName}"]`)].filter((el) => accessibleName(el) === name);
