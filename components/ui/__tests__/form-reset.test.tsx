// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A Select or TimePicker with a `name` is a form field: it posts its value,
 * and a form reset (React resets a form after its action succeeds) puts it
 * back on its default, as a browser field goes back by itself.
 */

import "@/components/block-editor/__tests__/dom";

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));

const { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } = await import("../select");
const { TimePicker } = await import("../time-picker");

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const form = () => host.querySelector("form")!;
const posted = () => Object.fromEntries(new FormData(form()));
const press = (el: Element | null) => {
  if (!el) throw new Error("nothing to press");
  act(() => {
    el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, ctrlKey: false }));
    (el as HTMLElement).click();
  });
};

describe("Select with a name, in a form", () => {
  const kind = (defaultValue?: string) => (
    <form>
      <Select name="kind" defaultValue={defaultValue}>
        <SelectTrigger aria-label="Kind">
          <SelectValue placeholder="Choose" />
        </SelectTrigger>
        <SelectContent sheetTitle="Kind">
          <SelectItem value="percent">Percent</SelectItem>
          <SelectItem value="flat">Flat</SelectItem>
        </SelectContent>
      </Select>
    </form>
  );
  const trigger = () => host.querySelector('button[role="combobox"]')!;
  const choose = (value: string) => {
    act(() => {
      trigger().dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, ctrlKey: false }));
      if (!document.querySelector("[data-value]")) (trigger() as HTMLElement).click();
    });
    act(() => document.querySelector<HTMLElement>(`[data-value="${value}"]`)!.click());
  };

  it("posts its default, then the chosen value, once", () => {
    act(() => root.render(kind("percent")));
    expect(posted()).toEqual({ kind: "percent" });
    choose("flat");
    expect([...new FormData(form())]).toEqual([["kind", "flat"]]);
  });

  it("posts an empty value with no default and nothing chosen", () => {
    act(() => root.render(kind()));
    expect(posted()).toEqual({ kind: "" });
  });

  it("goes back to its default when the form resets", () => {
    act(() => root.render(kind("percent")));
    choose("flat");
    act(() => form().reset());
    expect(posted()).toEqual({ kind: "percent" });
    expect(trigger().textContent).toBe("Percent");
  });

  it("posts nothing without a name", () => {
    act(() =>
      root.render(
        <form>
          <Select defaultValue="a">
            <SelectTrigger aria-label="Plain">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="a">A</SelectItem>
            </SelectContent>
          </Select>
        </form>,
      ),
    );
    expect([...new FormData(form())]).toEqual([]);
  });
});

describe("TimePicker with a name, in a form", () => {
  it("goes back to its default when the form resets", () => {
    act(() =>
      root.render(
        <form>
          <TimePicker name="bedtime" defaultValue="22:00" aria-label="Bedtime" />
        </form>,
      ),
    );
    press(host.querySelector('[data-slot="time-picker"]'));
    press(document.querySelector('[data-column="Hour"] button[aria-pressed="false"]'));
    expect(posted().bedtime).not.toBe("22:00");
    act(() => form().reset());
    expect(posted()).toEqual({ bedtime: "22:00" });
  });
});
