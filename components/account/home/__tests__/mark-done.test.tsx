// @vitest-environment jsdom
import type { ReactNode } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildPillowYear } from "@/lib/account-home/pillow-year";
import { sampleData, sampleInput, sampleRead, TODAY } from "@/lib/account-home/__tests__/pillow-year-sample";

const actions = vi.hoisted(() => ({ markWashDone: vi.fn() }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock("@/app/[lang]/account/activity-actions", () => actions);
vi.mock("sonner", () => ({ toast }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { upNextSlot } = await import("../up-next");
const { PillowYearTimeline } = await import("../pillow-year-timeline");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  actions.markWashDone.mockReset();
  toast.success.mockReset();
  toast.error.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const show = (node: ReactNode) => act(() => root.render(<>{node}</>));
const click = (el: Element) => act(async () => (el as HTMLElement).click());
const markDone = (scope: ParentNode) => [...scope.querySelectorAll<HTMLButtonElement>('[data-action="mark-done"]')];
const timeline = () => <PillowYearTimeline year={buildPillowYear(sampleInput())} today={TODAY} earns footer={null} />;

describe("Mark done", () => {
  it("in Up next calls markWashDone with the wash's task and date, then shows the points", async () => {
    actions.markWashDone.mockResolvedValue({ ok: true, points: 2, monthPoints: 5 });
    show(upNextSlot(sampleRead(), sampleData(), "en-US"));
    const [button] = markDone(host);
    expect(button?.textContent).toBe("Mark done");

    await click(button!);

    expect(actions.markWashDone).toHaveBeenCalledExactlyOnceWith("sheets", "2026-12-18");
    expect(toast.success).toHaveBeenCalledWith("Cover sheets washed · +2 points", { description: "Month complete · +5 more" });
    expect(button?.textContent).toBe("Done · +7");
    expect(button?.disabled).toBe(true);
  });

  it("in the Today card calls markWashDone with that row's wash", async () => {
    actions.markWashDone.mockResolvedValue({ ok: true, points: 4, monthPoints: 0 });
    show(timeline());
    const card = host.querySelector('[data-section="today-card"]')!;
    expect(markDone(host)).toHaveLength(2);
    expect(markDone(card)).toHaveLength(2);

    await click(card.querySelector('[data-row="wash:case:2026-12-18"] [data-action="mark-done"]')!);

    expect(actions.markWashDone).toHaveBeenCalledExactlyOnceWith("case", "2026-12-18");
    expect(toast.success).toHaveBeenCalledWith("Pillow cases washed · +4 points", undefined);
    expect(card.querySelector('[data-row="wash:case:2026-12-18"] [data-action="mark-done"]')?.textContent).toBe("Done · +4");
    expect(card.querySelector('[data-row="wash:sheets:2026-12-18"] [data-action="mark-done"]')?.textContent).toBe("DoneMark done");
  });

  it("says what went wrong and can be tried again", async () => {
    actions.markWashDone.mockResolvedValue({ ok: false, error: "Something went wrong. Please try again." });
    show(upNextSlot(sampleRead(), sampleData(), "en-US"));
    const [button] = markDone(host);

    await click(button!);

    expect(toast.error).toHaveBeenCalledWith("Something went wrong. Please try again.");
    expect(toast.success).not.toHaveBeenCalled();
    expect(button?.disabled).toBe(false);
    expect(button?.textContent).toBe("Mark done");
  });
});

describe("filter chips", () => {
  it("show only that filter's rows, as many as the chip says", async () => {
    show(timeline());
    const chips = [...host.querySelectorAll<HTMLButtonElement>('[role="group"] button')];
    expect(chips.map((c) => c.textContent)).toEqual(["All13", "Care5", "Sleep2", "Shop4", "Visits2"]);
    const rows = () => [...host.querySelectorAll<HTMLElement>("[data-row]")].filter((el) => !el.closest("details"));
    expect(rows()).toHaveLength(13);

    for (const [label, filter, n] of [["Care", "care", 5], ["Sleep", "sleep", 2], ["Shop", "shop", 4], ["Visits", "visits", 2]] as const) {
      await click(chips.find((c) => c.textContent?.startsWith(label))!);
      expect(rows().map((r) => r.dataset.filter), label).toEqual(Array(n).fill(filter));
    }
  });
});
