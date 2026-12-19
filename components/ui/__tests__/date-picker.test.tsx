// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));

const { DatePicker, DateRangePicker, DateTimePicker } = await import("../date-picker");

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
const day = (ymd: string) => document.querySelector(`td[data-day="${ymd}"] button`) as HTMLButtonElement | null;
const calendarOpen = () => document.querySelector('[data-slot="calendar"]') !== null;

describe("DatePicker", () => {
  it("renders our field button, never a browser date input", () => {
    const html = renderToStaticMarkup(<DatePicker value="2026-10-19" onChange={() => {}} id="d" />);
    expect(html).not.toMatch(/type="(date|datetime-local|month|week)"/);
    expect(html).toContain('data-slot="date-picker"');
    expect(html).toContain("Mon, 19 Oct 2026");
  });

  it("shows the placeholder with no value", () => {
    const html = renderToStaticMarkup(<DatePicker value="" onChange={() => {}} placeholder="Any day" />);
    expect(html).toContain("Any day");
  });

  it("posts the day in a form through a hidden input when it has a name", () => {
    const html = renderToStaticMarkup(<DatePicker name="paid_on" defaultValue="2026-12-19" />);
    expect(html).toMatch(/<input type="hidden" name="paid_on" value="2026-12-19"\/>/);
  });

  it("returns the clicked day as yyyy-MM-dd and closes", () => {
    const onChange = vi.fn();
    act(() => root.render(<DatePicker value="2026-12-10" onChange={onChange} />));
    click(host.querySelector('[data-slot="date-picker"]'));
    expect(calendarOpen()).toBe(true);
    click(day("2026-12-17"));
    expect(onChange).toHaveBeenCalledWith("2026-12-17");
    expect(calendarOpen()).toBe(false);
  });

  it("closes without a change when the chosen day is clicked again", () => {
    const onChange = vi.fn();
    act(() => root.render(<DatePicker value="2026-12-10" onChange={onChange} />));
    click(host.querySelector('[data-slot="date-picker"]'));
    click(day("2026-12-10"));
    expect(onChange).not.toHaveBeenCalled();
    expect(calendarOpen()).toBe(false);
  });

  it("disables days outside min and max", () => {
    act(() => root.render(<DatePicker value="2026-12-10" min="2026-12-05" max="2026-12-20" onChange={() => {}} />));
    click(host.querySelector('[data-slot="date-picker"]'));
    expect(day("2026-12-04")?.disabled ?? true).toBe(true);
    expect(day("2026-12-21")?.disabled ?? true).toBe(true);
    expect(day("2026-12-05")?.disabled).toBe(false);
    expect(day("2026-12-20")?.disabled).toBe(false);
  });

  it("can be cleared only when clearable", () => {
    const onChange = vi.fn();
    act(() => root.render(<DatePicker value="2026-12-10" onChange={onChange} />));
    click(host.querySelector('[data-slot="date-picker"]'));
    expect(document.body.textContent).not.toContain("Clear date");
    act(() => root.render(<DatePicker value="2026-12-10" onChange={onChange} clearable />));
    const clear = [...document.querySelectorAll("button")].find((b) => b.textContent === "Clear date");
    click(clear);
    expect(onChange).toHaveBeenCalledWith("");
  });
});

describe("DateTimePicker", () => {
  it("keeps the time when the day changes, and starts a new day at defaultTime", () => {
    const onChange = vi.fn();
    act(() => root.render(<DateTimePicker value="2026-12-10T14:30" onChange={onChange} aria-label="Start date" />));
    click(host.querySelector('[data-slot="date-picker"]'));
    click(day("2026-12-12"));
    expect(onChange).toHaveBeenLastCalledWith("2026-12-12T14:30");

    act(() => root.render(<DateTimePicker value="" onChange={onChange} defaultTime="23:59" aria-label="End date" />));
    expect(host.querySelector('input[type="time"]')?.getAttribute("aria-label")).toBe("End date, time");
    expect((host.querySelector('input[type="time"]') as HTMLInputElement).disabled).toBe(true);
    click(host.querySelector('[data-slot="date-picker"]'));
    click(document.querySelector('td[data-today] button'));
    expect(onChange.mock.lastCall?.[0]).toMatch(/^\d{4}-\d{2}-\d{2}T23:59$/);
  });
});

describe("DateRangePicker", () => {
  const edge = (name: "Start" | "End") =>
    [...host.querySelectorAll('[data-slot="date-range-picker"] button')].find((b) => b.textContent?.startsWith(`${name} `));

  it("sets the edge that was opened", () => {
    const onChange = vi.fn();
    act(() => root.render(<DateRangePicker value={{ from: "2026-12-01", to: "2026-12-20" }} onChange={onChange} />));
    click(edge("End"));
    click(day("2026-12-15"));
    expect(onChange).toHaveBeenCalledWith({ from: "2026-12-01", to: "2026-12-15" });
  });

  it("never lets the end come before the start", () => {
    const onChange = vi.fn();
    act(() => root.render(<DateRangePicker value={{ from: "2026-12-10", to: "2026-12-20" }} onChange={onChange} />));
    click(edge("End"));
    click(day("2026-12-05"));
    expect(onChange).toHaveBeenCalledWith({ from: "2026-12-05", to: "2026-12-05" });

    act(() => root.render(<DateRangePicker value={{ from: "2026-12-10", to: "2026-12-20" }} onChange={onChange} />));
    click(edge("Start"));
    click(day("2026-12-25"));
    expect(onChange).toHaveBeenLastCalledWith({ from: "2026-12-25", to: "2026-12-25" });
  });

  it("closes without a change when the edge's own day is clicked again", () => {
    const onChange = vi.fn();
    act(() => root.render(<DateRangePicker value={{ from: "2026-12-01", to: "2026-12-20" }} onChange={onChange} />));
    click(edge("End"));
    click(day("2026-12-20"));
    expect(onChange).not.toHaveBeenCalled();
    expect(calendarOpen()).toBe(false);
  });

  it("leaves an open end open", () => {
    const onChange = vi.fn();
    act(() => root.render(<DateRangePicker value={{ from: "", to: "" }} onChange={onChange} clearable />));
    expect(host.textContent).toContain("Start date");
    click(edge("Start"));
    click(document.querySelector('td[data-today] button'));
    expect(onChange.mock.lastCall?.[0].to).toBe("");
  });

  it("in months, snaps the start to the 1st and the end to the last day", () => {
    const onChange = vi.fn();
    act(() =>
      root.render(<DateRangePicker unit="month" value={{ from: "2026-07-01", to: "2026-12-31" }} onChange={onChange} />),
    );
    expect(host.textContent).toContain("Jul 2026");
    click(edge("End"));
    click(day("2026-11-13"));
    expect(onChange).toHaveBeenLastCalledWith({ from: "2026-07-01", to: "2026-11-30" });

    act(() =>
      root.render(<DateRangePicker unit="month" value={{ from: "2026-06-01", to: "2026-06-30" }} onChange={onChange} />),
    );
    click(edge("Start"));
    click(day("2026-07-13"));
    expect(onChange).toHaveBeenLastCalledWith({ from: "2026-07-01", to: "2026-07-31" });
  });

  it("clears both ends from the pill", () => {
    const onChange = vi.fn();
    act(() =>
      root.render(
        <DateRangePicker value={{ from: "2026-12-01", to: "2026-12-20" }} onChange={onChange} clearable aria-label="Order dates" />,
      ),
    );
    click(host.querySelector('[aria-label="Clear order dates"]'));
    expect(onChange).toHaveBeenCalledWith({ from: "", to: "" });
  });
});
