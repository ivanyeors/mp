// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const viewport = vi.hoisted(() => ({ mobile: false }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => viewport.mobile }));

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
  viewport.mobile = false;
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
    const time = host.querySelector<HTMLButtonElement>('[data-slot="time-picker"]');
    expect(time?.getAttribute("aria-label")).toBe("End date, time");
    expect(time?.disabled).toBe(true);
    click(host.querySelector('[data-slot="date-picker"]'));
    click(document.querySelector('td[data-today] button'));
    expect(onChange.mock.lastCall?.[0]).toMatch(/^\d{4}-\d{2}-\d{2}T23:59$/);
  });

  it("picks the time with our TimePicker, never a browser time input", () => {
    const onChange = vi.fn();
    act(() => root.render(<DateTimePicker value="2026-12-10T14:30" onChange={onChange} aria-label="Start date" />));
    expect(host.querySelector('input[type="time"]')).toBeNull();
    const time = host.querySelector('[data-slot="time-picker"]');
    expect(time?.textContent).toBe("2:30 pm");
    click(time);
    click([...document.querySelectorAll('[data-column="Hour"] button')].find((b) => b.textContent === "5"));
    expect(onChange).toHaveBeenLastCalledWith("2026-12-10T17:30");
  });

  it("always offers defaultTime's minute, so an end of day can be chosen again", () => {
    act(() => root.render(<DateTimePicker value="2026-12-10T18:00" onChange={() => {}} defaultTime="23:59" aria-label="End date" />));
    click(host.querySelector('[data-slot="time-picker"]'));
    expect([...document.querySelectorAll('[data-column="Minute"] button')].map((b) => b.textContent)).toContain("59");
  });
});

describe("Calendar month and year menus", () => {
  const menus = () => [...document.querySelectorAll<HTMLButtonElement>('[data-slot="calendar-dropdown"]')];
  const item = (text: string) => [...document.querySelectorAll("[data-value]")].find((el) => el.textContent === text);
  const openMenu = (el: Element | undefined) => {
    if (!el) throw new Error("no menu");
    act(() => {
      el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, ctrlKey: false }));
      if (!document.querySelector("[data-value]")) (el as HTMLElement).click();
    });
  };

  for (const mobile of [false, true]) {
    it(`are our Select, not a browser select (${mobile ? "phone" : "desktop"})`, () => {
      viewport.mobile = mobile;
      act(() => root.render(<DatePicker value="2026-12-10" onChange={() => {}} />));
      click(host.querySelector('[data-slot="date-picker"]'));
      expect(document.querySelector("select")).toBeNull();
      expect(menus().map((m) => m.textContent)).toEqual(["Dec", "2026"]);
      expect(menus().map((m) => m.getAttribute("aria-label"))).toEqual(["Choose the Month", "Choose the Year"]);

      openMenu(menus()[1]);
      click(item("2027"));
      expect(menus().map((m) => m.textContent)).toEqual(["Dec", "2027"]);
      expect(calendarOpen()).toBe(true);

      openMenu(menus()[0]);
      click(item("Mar"));
      expect(menus().map((m) => m.textContent)).toEqual(["Mar", "2027"]);
      expect(day("2027-03-15")).not.toBeNull();
    });
  }
});

describe("DateRangePicker", () => {
  type Range = { from: string; to: string };
  type Props = Partial<React.ComponentProps<typeof DateRangePicker>>;

  // Holds the value as a page does, so a second visit starts from what was emitted.
  const mount = (value: Range, props: Props = {}) => {
    const onChange = vi.fn<(next: Range) => void>();
    const Page = () => {
      const [range, setRange] = useState(value);
      return (
        <DateRangePicker
          value={range}
          onChange={(next) => {
            onChange(next);
            setRange(next);
          }}
          {...props}
        />
      );
    };
    act(() => root.render(<Page />));
    return onChange;
  };
  const edge = (name: "Start" | "End") =>
    [...host.querySelectorAll('[data-slot="date-range-picker"] button')].find((b) =>
      b.textContent?.startsWith(`${name} date: `),
    );
  const popover = () => document.querySelector('[data-slot="popover-content"]');
  const button = (text: string) => [...(popover()?.querySelectorAll("button") ?? [])].find((b) => b.textContent === text);
  const summary = () => document.querySelector('[data-slot="date-range-summary"]')?.textContent;
  const choosing = () => popover()?.querySelector('[role="status"]')?.textContent;
  const inBand = () =>
    [...document.querySelectorAll("td[data-selected] button")].map((b) => b.closest("td")?.getAttribute("data-day"));
  const hover = (ymd: string) =>
    act(() => {
      day(ymd)?.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    });
  const escape = () =>
    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    });
  // Radix starts listening for outside presses a tick after opening.
  const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 0)));
  const clickAway = () => {
    act(() => {
      document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
      document.body.click();
    });
  };
  // The month and year menus are our Select: open one, then read or choose from its list.
  const openMenu = (label: RegExp, index: number) => {
    const menu = [...document.querySelectorAll<HTMLButtonElement>('[data-slot="calendar-dropdown"]')].filter((el) =>
      label.test(el.getAttribute("aria-label") ?? ""),
    )[index];
    act(() => {
      menu.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, ctrlKey: false }));
      if (!document.querySelector("[data-value]")) menu.click();
    });
    return [...document.querySelectorAll("[data-value]")].map((el) => el.getAttribute("data-value"));
  };
  const jump = (label: RegExp, index: number, value: number) => {
    openMenu(label, index);
    click(document.querySelector(`[data-value="${value}"]`));
  };

  const DECEMBER = { from: "2026-12-10", to: "2026-12-20" };

  it("picks mid-month to mid-month across months, in one emit", () => {
    const onChange = mount({ from: "2026-08-01", to: "2026-08-31" });
    click(edge("Start"));
    click(day("2026-08-05"));
    expect(onChange).not.toHaveBeenCalled();
    expect(calendarOpen()).toBe(true);
    click(day("2026-09-17"));
    expect(onChange.mock.calls).toEqual([[{ from: "2026-08-05", to: "2026-09-17" }]]);
    expect(calendarOpen()).toBe(false);
    expect(host.textContent).toContain("5 Aug 2026");
    expect(host.textContent).toContain("17 Sept 2026");
  });

  it("picks across years by jumping the month and year", () => {
    const onChange = mount(DECEMBER);
    click(edge("Start"));
    jump(/year/i, 0, 2024);
    jump(/month/i, 0, 10);
    click(day("2024-11-13"));
    jump(/year/i, 1, 2026);
    jump(/month/i, 1, 1);
    click(day("2026-02-18"));
    expect(onChange.mock.calls).toEqual([[{ from: "2024-11-13", to: "2026-02-18" }]]);
  });

  it("can pick a single day", () => {
    const onChange = mount(DECEMBER);
    click(edge("Start"));
    click(day("2026-12-15"));
    click(day("2026-12-15"));
    expect(onChange.mock.calls).toEqual([[{ from: "2026-12-15", to: "2026-12-15" }]]);
  });

  it("opened on Start, moves on to the end, and an earlier day becomes the new start", () => {
    const onChange = mount(DECEMBER);
    click(edge("Start"));
    expect(choosing()).toBe("Choose the start date");
    expect(edge("Start")?.getAttribute("aria-expanded")).toBe("true");
    click(day("2026-12-25"));
    expect(choosing()).toBe("Choose the end date");
    expect(edge("End")?.getAttribute("aria-expanded")).toBe("true");
    click(day("2026-12-03"));
    expect(onChange).not.toHaveBeenCalled();
    expect(choosing()).toBe("Choose the end date");
    click(day("2026-12-08"));
    expect(onChange.mock.calls).toEqual([[{ from: "2026-12-03", to: "2026-12-08" }]]);
  });

  it("opened on End, sets the end and closes", () => {
    const onChange = mount(DECEMBER);
    click(edge("End"));
    expect(choosing()).toBe("Choose the end date");
    click(day("2026-12-15"));
    expect(onChange.mock.calls).toEqual([[{ from: "2026-12-10", to: "2026-12-15" }]]);
    expect(calendarOpen()).toBe(false);
  });

  it("opened on End, a day before the start becomes the start and it waits for an end", () => {
    const onChange = mount(DECEMBER);
    click(edge("End"));
    click(day("2026-12-05"));
    expect(onChange).not.toHaveBeenCalled();
    expect(choosing()).toBe("Choose the end date");
    click(day("2026-12-07"));
    expect(onChange.mock.calls).toEqual([[{ from: "2026-12-05", to: "2026-12-07" }]]);
  });

  it("closes without a change when the edge's own day is clicked again", () => {
    const onChange = mount(DECEMBER);
    click(edge("End"));
    click(day("2026-12-20"));
    expect(onChange).not.toHaveBeenCalled();
    expect(calendarOpen()).toBe(false);
  });

  it("throws the draft away when closed early", async () => {
    const onChange = mount(DECEMBER);
    for (const leave of [escape, clickAway]) {
      click(edge("Start"));
      await settle();
      click(day("2026-12-25"));
      expect(edge("Start")?.textContent).toContain("25 Dec 2026");
      leave();
      expect(calendarOpen()).toBe(false);
      expect(edge("Start")?.textContent).toContain("10 Dec 2026");
      expect(edge("End")?.textContent).toContain("20 Dec 2026");
    }
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps the draft when the other edge is pressed while open", async () => {
    const onChange = mount(DECEMBER);
    click(edge("Start"));
    await settle();
    click(day("2026-12-25"));
    click(edge("End"));
    click(day("2026-12-28"));
    expect(onChange.mock.calls).toEqual([[{ from: "2026-12-25", to: "2026-12-28" }]]);
  });

  it("from nothing, a picker that is not clearable still waits for both edges", () => {
    const onChange = mount({ from: "", to: "" }, { min: "2026-12-01", max: "2026-12-31" });
    click(edge("End"));
    click(day("2026-12-20"));
    expect(onChange).not.toHaveBeenCalled();
    expect(choosing()).toBe("Choose the start date");
    click(day("2026-12-11"));
    expect(onChange.mock.calls).toEqual([[{ from: "2026-12-11", to: "2026-12-20" }]]);
  });

  it("previews the band up to the hovered day while choosing the end", () => {
    mount({ from: "2026-08-01", to: "2026-08-02" });
    click(edge("Start"));
    click(day("2026-08-29"));
    expect(inBand()).toEqual(["2026-08-29"]);
    hover("2026-09-02");
    expect(inBand()).toEqual(["2026-08-29", "2026-08-30", "2026-08-31", "2026-09-01", "2026-09-02"]);
    expect(summary()).toBe("29 Aug 2026 – 2 Sept 2026 · 5 days");
    hover("2026-08-20");
    expect(inBand()).toEqual(["2026-08-29"]);
  });

  it("does not preview an end the person never pointed at, after jumping months", () => {
    mount({ from: "2026-08-01", to: "2026-08-02" });
    click(edge("Start"));
    click(day("2026-08-05"));
    jump(/month/i, 0, 9);
    expect(summary()).toBe("From 5 Aug 2026");
    expect(inBand()).toEqual([]);
  });

  it("draws every day once, with none from outside its month", () => {
    mount({ from: "2026-12-10", to: "2027-01-20" });
    click(edge("Start"));
    const drawn = [...document.querySelectorAll("td[data-day] button")].map((b) => b.closest("td")!);
    const days = drawn.map((td) => td.getAttribute("data-day"));
    expect(document.querySelectorAll("table")).toHaveLength(2);
    expect(days).toHaveLength(62);
    expect(new Set(days).size).toBe(62);
    expect(drawn.some((td) => td.hasAttribute("data-outside"))).toBe(false);
  });

  it("shows one month on mobile", () => {
    viewport.mobile = true;
    mount({ from: "2026-08-05", to: "2026-09-17" });
    click(edge("End"));
    expect(document.querySelectorAll("table")).toHaveLength(1);
    expect(day("2026-09-17")).not.toBeNull();
    hover("2026-09-09");
    expect(summary()).toContain("44 days");
  });

  it("keeps days and navigation inside min and max", () => {
    const onChange = mount({ from: "2026-11-10", to: "2026-12-20" }, { min: "2026-10-05", max: "2026-12-22" });
    click(edge("Start"));
    expect(day("2026-12-22")?.disabled).toBe(false);
    expect(day("2026-12-23")?.disabled).toBe(true);
    click(day("2026-12-23"));
    expect(choosing()).toBe("Choose the start date");
    const nav = (name: RegExp) =>
      [...document.querySelectorAll("nav button")].find((b) => name.test(b.getAttribute("aria-label") ?? ""));
    expect(nav(/next/i)?.getAttribute("aria-disabled")).toBe("true");
    click(nav(/previous/i));
    expect(nav(/previous/i)?.getAttribute("aria-disabled")).toBe("true");
    expect(day("2026-10-04")?.disabled).toBe(true);
    expect(day("2026-10-05")?.disabled).toBe(false);
    expect(openMenu(/year/i, 0)).toEqual(["2026"]);
    click(document.querySelector('[data-value="2026"]'));
    // The last month always sits on the right, never alone.
    jump(/month/i, 0, 11);
    expect(document.querySelectorAll("table")).toHaveLength(2);
    expect(day("2026-12-22")).not.toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  describe("presets", () => {
    const presets = [
      { label: "Last 7 days", range: { from: "2026-12-16", to: "2026-12-22" } },
      { label: "This year", range: { from: "2026-01-01", to: "2026-12-22" } },
      { label: "Last 12 months", range: { from: "2026-01-01", to: "2026-12-22" } },
    ];
    const active = () =>
      [...document.querySelectorAll('[aria-label="Quick ranges"] [aria-pressed="true"]')].map((b) => b.textContent);

    it("emits the preset's range once and closes", () => {
      const onChange = mount(DECEMBER, { presets });
      click(edge("Start"));
      expect(active()).toEqual([]);
      click(button("Last 7 days"));
      expect(onChange.mock.calls).toEqual([[presets[0].range]]);
      expect(calendarOpen()).toBe(false);
      click(edge("Start"));
      expect(active()).toEqual(["Last 7 days"]);
      click(day("2026-12-18"));
      expect(active()).toEqual([]);
    });

    it("marks the one that was chosen when two are the same range", () => {
      mount(DECEMBER, { presets });
      click(edge("Start"));
      click(button("Last 12 months"));
      click(edge("Start"));
      expect(active()).toEqual(["Last 12 months"]);
    });

    it("has no preset area without the prop", () => {
      mount(DECEMBER);
      click(edge("Start"));
      expect(document.querySelector('[aria-label="Quick ranges"]')).toBeNull();
    });
  });

  describe("clearable", () => {
    it("keeps a start alone, by the button or by clicking away, but not on Esc", async () => {
      const onChange = mount({ from: "", to: "" }, { clearable: true, min: "2026-12-01", max: "2026-12-31" });
      click(edge("Start"));
      click(day("2026-12-09"));
      escape();
      expect(onChange).not.toHaveBeenCalled();
      click(edge("Start"));
      click(day("2026-12-09"));
      click(button("No end date"));
      expect(onChange.mock.calls).toEqual([[{ from: "2026-12-09", to: "" }]]);
      click(edge("Start"));
      await settle();
      click(day("2026-12-11"));
      clickAway();
      expect(onChange).toHaveBeenLastCalledWith({ from: "2026-12-11", to: "" });
      expect(onChange).toHaveBeenCalledTimes(2);
    });

    it("keeps an end alone, and a start added later completes it", () => {
      const onChange = mount({ from: "", to: "" }, { clearable: true, min: "2026-12-01", max: "2026-12-31" });
      click(edge("End"));
      click(day("2026-12-20"));
      expect(onChange).toHaveBeenLastCalledWith({ from: "", to: "2026-12-20" });
      click(edge("Start"));
      click(day("2026-12-04"));
      expect(onChange).toHaveBeenLastCalledWith({ from: "2026-12-04", to: "2026-12-20" });
      expect(onChange).toHaveBeenCalledTimes(2);
    });

    it("drops one edge, or both from the popover or the pill", () => {
      const onChange = mount(DECEMBER, { clearable: true, "aria-label": "Order dates" });
      click(edge("Start"));
      click(button("No start date"));
      expect(onChange).toHaveBeenLastCalledWith({ from: "", to: "2026-12-20" });
      click(edge("End"));
      click(button("Clear"));
      expect(onChange).toHaveBeenLastCalledWith({ from: "", to: "" });
      const again = mountAgain(DECEMBER);
      click(host.querySelector('[aria-label="Clear order dates"]'));
      expect(again).toHaveBeenCalledWith({ from: "", to: "" });
    });

    const mountAgain = (value: Range) => {
      act(() => root.unmount());
      root = createRoot(host);
      return mount(value, { clearable: true, "aria-label": "Order dates" });
    };

    it("offers no clearing when it is not clearable", () => {
      mount(DECEMBER);
      click(edge("Start"));
      click(day("2026-12-12"));
      expect(button("Clear")).toBeUndefined();
      expect(button("No end date")).toBeUndefined();
    });
  });
});
