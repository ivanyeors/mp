// @vitest-environment jsdom
import type { ReactNode } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CareHome } from "@/lib/account-home/care";
import { personWashes } from "@/lib/account-home/pillow-year";
import { PEOPLE_FOUR, peopleData, peopleRead } from "@/lib/account-home/__tests__/people-sample";

vi.mock("@/app/[lang]/account/activity-actions", () => ({ markWashDone: vi.fn(), setWashDay: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/customer-pillow/pillow-drawing", () => ({ PillowXray: () => <div data-drawing="pillow" /> }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { ShowingProvider, ShowingRow } = await import("../showing");
const { upNextSlot } = await import("../up-next");
const { pillowYearSlot } = await import("../pillow-year");
const { PillowsTile } = await import("../pillows-tile");
const { careCalendarSlot } = await import("../care-calendar");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const CARE: CareHome = {
  today: "2026-12-18",
  washDay: 5,
  washDaySetOn: null,
  pillows: peopleRead().pillows.map((p) => ({ arrivedOn: p.arrivedOn, person: p.person })),
  ticks: peopleRead().ticks,
  amounts: { sheets: 1, case: 2, whole: 5 },
};

let host: HTMLDivElement;
let root: Root;
let errors: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  errors = vi.spyOn(console, "error");
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  errors.mockRestore();
});

function page() {
  const read = peopleRead();
  const data = peopleData();
  return (
    <ShowingProvider>
      <ShowingRow people={PEOPLE_FOUR} />
      {upNextSlot(read, data, "en-US")}
      <PillowsTile
        people={PEOPLE_FOUR}
        readjustmentOn={{}}
        due={personWashes(read, data)}
        complimentary={null}
        links={{ bookings: "/b", book: "/a?type=readjustment", care: "/c", terms: "/t" }}
      />
      {pillowYearSlot(read, data, "en-US")}
      {careCalendarSlot(CARE, data.pillows, "en-US")}
    </ShowingProvider>
  );
}

function renderPage() {
  act(() => root.render(page()));
}

const shown = (el: Element) => !el.closest(".hidden");
const visible = (selector: string) => [...host.querySelectorAll(selector)].filter(shown);
const words = (el: Element | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const chip = (label: string) =>
  [...host.querySelectorAll<HTMLButtonElement>('[data-section="showing"] button')].find((b) => words(b) === label || words(b).endsWith(label))!;
const timelineRows = () => visible('[data-tile="pillow-year"] [data-row]').filter((r) => !r.closest("details"));

describe("the Showing row", () => {
  it("paints Everyone first from the server, with each person's part already there and hidden", () => {
    const server = document.createElement("div");
    server.innerHTML = renderToString(page());
    const pressed = [...server.querySelectorAll('[data-section="showing"] button')].map((b) => b.getAttribute("aria-pressed"));
    expect(pressed).toEqual(["true", "false", "false", "false", "false"]);
    const parts = [...server.querySelectorAll("[data-shown-for]")];
    const forEveryone = parts.filter((el) => el.getAttribute("data-shown-for")!.split(" ").includes("everyone"));
    const forOthers = parts.filter((el) => !el.getAttribute("data-shown-for")!.split(" ").includes("everyone"));
    expect(forEveryone.length).toBeGreaterThan(0);
    expect(forOthers.length).toBeGreaterThan(0);
    expect(forEveryone.map((el) => el.className)).toEqual(forEveryone.map(() => "contents"));
    expect(forOthers.map((el) => el.className)).toEqual(forOthers.map(() => "hidden"));
    const rows = [...server.querySelectorAll('[data-tile="pillow-year"] [data-row]')].filter((r) => !r.closest("details") && !r.closest(".hidden"));
    expect(rows).toHaveLength(14);
  });

  it("is a group of buttons a keyboard reaches, each saying whether it is pressed", () => {
    renderPage();
    const group = host.querySelector('[data-section="showing"] [role="group"]')!;
    expect(group.getAttribute("aria-labelledby")).toBe("home-showing-label");
    expect(words(host.querySelector("#home-showing-label") ?? undefined)).toBe("Showing");
    const buttons = [...group.querySelectorAll("button")];
    expect(buttons.map(words)).toEqual(["YMDEveryone", "YYou", "MMum", "DDad", "JJamie"]);
    for (const b of buttons) {
      expect(b.tagName).toBe("BUTTON");
      expect(b.tabIndex).toBe(0);
      b.focus();
      expect(document.activeElement).toBe(b);
    }
    expect(buttons.map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false", "false", "false", "false"]);
  });

  it("narrows Up next, the pillow cards, the timeline and Today to the person chosen, without errors", () => {
    renderPage();
    expect(visible('[data-tile="up-next"]').map((e) => e.querySelector("h2")?.textContent)).toEqual(["Wash the cover sheets"]);
    expect(visible("[data-person]").map((e) => e.getAttribute("data-person"))).toEqual(["holder", "s-mum", "s-dad", "s-jamie"]);
    expect(timelineRows()).toHaveLength(14);

    act(() => chip("Mum").click());
    expect(chip("Mum").getAttribute("aria-pressed")).toBe("true");
    expect(chip("Everyone").getAttribute("aria-pressed")).toBe("false");
    expect(visible('[data-tile="up-next"]').map((e) => e.querySelector("h2")?.textContent)).toEqual(["Wash the cover sheets"]);
    expect(visible("[data-person]").map((e) => e.getAttribute("data-person"))).toEqual(["s-mum"]);
    expect(timelineRows()).toHaveLength(6);
    expect(words(visible('[data-section="today-card"]')[0])).toContain("2 things for Mum");
    expect(visible('[data-tile="care-calendar"]').map((e) => e.getAttribute("data-care"))).toEqual([null]);

    act(() => chip("Dad").click());
    expect(timelineRows()).toHaveLength(8);
    expect(words(visible('[data-section="today-card"]')[0])).toContain("3 things for Dad");

    act(() => chip("You").click());
    expect(timelineRows()).toHaveLength(10);
    expect(words(visible('[data-section="today-card"]')[0])).toContain("4 things for you");

    act(() => chip("Everyone").click());
    expect(timelineRows()).toHaveLength(14);
    expect(errors).not.toHaveBeenCalled();
  });

  it("shows Jamie's Mbolster with nothing to do and nothing on the calendar", () => {
    renderPage();
    act(() => chip("Jamie").click());
    expect(visible('[data-tile="up-next"]').map(words)).toEqual(["UP NEXTNothing to do for JamieAn Mbolster has no wash dates"]);
    expect(visible('[data-tile="care-calendar"]').map((e) => e.getAttribute("data-care"))).toEqual(["nothing-on"]);
    expect(words(visible('[data-care="nothing-on"]')[0])).toContain("Nothing on Jamie's calendar");
    expect(words(visible('[data-section="nothing-on"]')[0])).toBe(
      "Nothing on Jamie's calendarAn Mbolster has no wash dates and is not re-adjusted. Its fillings warranty runs until 20 Nov 2036.",
    );
    expect(timelineRows().map((r) => r.getAttribute("data-row"))).toEqual(["write-review:p-bolster"]);
    expect(words(visible('[data-person="s-jamie"]')[0])).toContain("No wash dates for an Mbolster");
    expect(errors).not.toHaveBeenCalled();
  });

  it("picks a person from their card, and Show everyone goes back", () => {
    renderPage();
    const showDad = [...host.querySelectorAll("button")].find((b) => words(b) === "Show only Dad")!;
    act(() => showDad.click());
    expect(chip("Dad").getAttribute("aria-pressed")).toBe("true");
    expect(visible("[data-person]").map((e) => e.getAttribute("data-person"))).toEqual(["s-dad"]);
    act(() => [...host.querySelectorAll("button")].find((b) => words(b) === "Show everyone")!.click());
    expect(chip("Everyone").getAttribute("aria-pressed")).toBe("true");
    expect(visible("[data-person]")).toHaveLength(4);
  });

  it("moves focus to the chosen person's chip after Show only, and to Everyone after Show everyone", () => {
    renderPage();
    const press = (label: string) => {
      const button = [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) => shown(b) && words(b) === label)!;
      button.focus();
      expect(document.activeElement).toBe(button);
      act(() => button.click());
    };
    press("Show only Dad");
    expect(document.activeElement).toBe(chip("Dad"));
    expect(document.activeElement).not.toBe(document.body);
    press("Show everyone");
    expect(document.activeElement).toBe(chip("Everyone"));
    press("Show only you");
    expect(document.activeElement).toBe(chip("You"));
    expect(chip("You").getAttribute("aria-pressed")).toBe("true");
  });

  it("moves focus to the more menu, now named for them, when the person chosen is under more", () => {
    const six = [
      ...PEOPLE_FOUR,
      { ...PEOPLE_FOUR[2]!, key: "s-ahma", name: "Ah Ma" },
      { ...PEOPLE_FOUR[2]!, key: "s-sam", name: "Sam" },
    ];
    act(() =>
      root.render(
        <ShowingProvider>
          <ShowingRow people={six} />
          <PillowsTile people={six} readjustmentOn={{}} links={{ bookings: "/b", book: "/a?type=readjustment", care: "/c", terms: "/t" }} />
        </ShowingProvider>,
      ),
    );
    const showSam = [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) => words(b) === "Show only Sam")!;
    showSam.focus();
    act(() => showSam.click());
    const more = host.querySelector<HTMLButtonElement>('[data-showing-chip="more"]')!;
    expect(document.activeElement).toBe(more);
    expect(words(more)).toBe("SSam");
  });

  it("shows each pillow what is due for it on its card, with no button to tick it there", () => {
    renderPage();
    const mum = visible('[data-person="s-mum"]')[0]!;
    expect(words(mum.querySelector('[data-section="pillow-due"]') ?? undefined)).toBe("Due todaySheets and case+3 points");
    expect(mum.querySelector('[data-section="pillow-due"] button')).toBeNull();
    expect([...mum.querySelectorAll("button")].map(words)).toEqual(["Show only Mum"]);
  });
});
