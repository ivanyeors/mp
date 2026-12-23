// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TimePicker, clockLabel } from "../time-picker";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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
  document.body.innerHTML = "";
});

const click = (el: Element | null | undefined) => {
  if (!el) throw new Error("nothing to click");
  act(() => {
    el.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    (el as HTMLElement).click();
  });
};
const trigger = () => host.querySelector<HTMLButtonElement>('[data-slot="time-picker"]');
const column = (name: "Hour" | "Minute" | "AM or PM") => document.querySelector(`[data-column="${name}"]`);
const options = (name: "Hour" | "Minute" | "AM or PM") => [...(column(name)?.querySelectorAll("button") ?? [])];
const option = (name: "Hour" | "Minute" | "AM or PM", text: string) => options(name).find((b) => b.textContent === text);
const pressed = () => [...document.querySelectorAll('[data-column] button[aria-pressed="true"]')].map((b) => b.textContent);
const button = (text: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === text);

// Holds the value as a page does, so each tap starts from the one before.
const mount = (value: string, props: Partial<React.ComponentProps<typeof TimePicker>> = {}) => {
  const onChange = vi.fn<(next: string) => void>();
  const Page = () => {
    const [time, setTime] = useState(value);
    return (
      <TimePicker
        value={time}
        onChange={(next) => {
          onChange(next);
          setTime(next);
        }}
        {...props}
      />
    );
  };
  act(() => root.render(<Page />));
  return onChange;
};

describe("clockLabel", () => {
  it("prints the 24-hour string on the 12-hour clock", () => {
    expect(clockLabel("00:00")).toBe("12:00 am");
    expect(clockLabel("09:05")).toBe("9:05 am");
    expect(clockLabel("12:00")).toBe("12:00 pm");
    expect(clockLabel("23:59")).toBe("11:59 pm");
  });
});

describe("TimePicker", () => {
  it("renders our field button, never a browser time input", () => {
    const html = renderToStaticMarkup(<TimePicker value="22:15" onChange={() => {}} id="t" />);
    expect(html).not.toMatch(/type="time"/);
    expect(html).toContain('data-slot="time-picker"');
    expect(html).toContain("10:15 pm");
  });

  it("shows the placeholder with no value", () => {
    expect(renderToStaticMarkup(<TimePicker value="" onChange={() => {}} />)).toContain("Pick a time");
    expect(renderToStaticMarkup(<TimePicker value="" onChange={() => {}} placeholder="Time" />)).toContain(">Time<");
  });

  it("posts the time in a form through a hidden input when it has a name", () => {
    expect(renderToStaticMarkup(<TimePicker name="bedtime" defaultValue="23:30" />)).toMatch(
      /<input type="hidden" name="bedtime" value="23:30"\/>/,
    );
    expect(renderToStaticMarkup(<TimePicker name="bedtime" />)).toMatch(/<input type="hidden" name="bedtime" value=""\/>/);
  });

  it("opens on the chosen time and returns each tap as HH:mm", () => {
    const onChange = mount("22:15");
    click(trigger());
    expect(pressed()).toEqual(["10", "15", "pm"]);
    click(option("Hour", "11"));
    expect(onChange).toHaveBeenLastCalledWith("23:15");
    click(option("Minute", "40"));
    expect(onChange).toHaveBeenLastCalledWith("23:40");
    click(option("AM or PM", "am"));
    expect(onChange).toHaveBeenLastCalledWith("11:40");
    expect(trigger()?.textContent).toBe("11:40 am");
  });

  it("reads 12 as midnight in the morning and noon in the afternoon", () => {
    const onChange = mount("09:00");
    click(trigger());
    click(option("Hour", "12"));
    expect(onChange).toHaveBeenLastCalledWith("00:00");
    click(option("AM or PM", "pm"));
    expect(onChange).toHaveBeenLastCalledWith("12:00");
  });

  it("stays open until Done, and does not report the time it already has", () => {
    const onChange = mount("07:00");
    click(trigger());
    click(option("Hour", "7"));
    expect(onChange).not.toHaveBeenCalled();
    expect(column("Hour")).not.toBeNull();
    click(button("Done"));
    expect(column("Hour")).toBeNull();
  });

  it("with nothing chosen, marks nothing and fills the first tap from openAt", () => {
    const onChange = mount("", { openAt: "22:00" });
    click(trigger());
    expect(pressed()).toEqual([]);
    click(option("Hour", "11"));
    expect(onChange).toHaveBeenLastCalledWith("23:00");
    expect(pressed()).toEqual(["11", "00", "pm"]);
  });

  it("offers minutes by step, plus the chosen minute and openAt's", () => {
    mount("18:07", { step: 15, openAt: "23:59" });
    click(trigger());
    expect(options("Minute").map((b) => b.textContent)).toEqual(["00", "07", "15", "30", "45", "59"]);
  });

  it("offers every five minutes unless told otherwise", () => {
    mount("18:00");
    click(trigger());
    expect(options("Minute")).toHaveLength(12);
  });

  it("keeps its own value when uncontrolled, for a form to read", () => {
    act(() => root.render(<TimePicker name="wokeAt" defaultValue="07:00" />));
    click(trigger());
    click(option("Minute", "30"));
    expect(host.querySelector<HTMLInputElement>('input[name="wokeAt"]')?.value).toBe("07:30");
  });

  it("uncontrolled, follows a default that arrives later, until the person picks", () => {
    act(() => root.render(<TimePicker name="bedtime" defaultValue="" />));
    act(() => root.render(<TimePicker name="bedtime" defaultValue="22:15" />));
    expect(trigger()?.textContent).toBe("10:15 pm");
    click(trigger());
    click(option("Minute", "30"));
    act(() => root.render(<TimePicker name="bedtime" defaultValue="21:00" />));
    expect(host.querySelector<HTMLInputElement>('input[name="bedtime"]')?.value).toBe("22:30");
  });

  it("moves between options and columns with the arrow keys", () => {
    mount("22:15");
    click(trigger());
    const key = (name: string) =>
      act(() => {
        document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true }));
      });
    act(() => option("Hour", "10")?.focus());
    key("ArrowDown");
    expect(document.activeElement?.textContent).toBe("11");
    key("ArrowRight");
    expect(document.activeElement?.textContent).toBe("15");
    key("ArrowUp");
    expect(document.activeElement?.textContent).toBe("10");
    key("ArrowRight");
    expect(document.activeElement?.textContent).toBe("pm");
  });

  it("does not open when disabled", () => {
    act(() => root.render(<TimePicker value="" onChange={() => {}} disabled />));
    expect(trigger()?.disabled).toBe(true);
  });
});
