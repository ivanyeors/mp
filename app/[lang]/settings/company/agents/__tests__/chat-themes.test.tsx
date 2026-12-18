import { isValidElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ThemeMonth } from "@/lib/support/chat-themes";

vi.mock("../copy-button", () => ({
  CopyButton: ({ text, label, children }: { text: string; label: string; children?: unknown }) => (
    <button type="button" title={label} data-copy={text}>
      {children as string}
    </button>
  ),
}));

const { OtherQuestionsGrouped } = await import("../chat-themes");

const november: ThemeMonth = {
  month: "2026-11",
  questions: 240,
  customers: 131,
  sampled: false,
  themes: [
    { name: "Pillow sprays", description: "Whether the shop sells a spray for pillows.", customers: 9, questions: 11 },
    { name: "Gift wrapping", description: "Whether an order can be wrapped as a gift.", customers: 6, questions: 6 },
  ],
};
const october: ThemeMonth = { month: "2026-10", questions: 2000, customers: 1204, sampled: true, themes: [] };

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const decode = (s: string) => s.replace(/&#10;/g, "\n").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&");

describe("Other questions, grouped", () => {
  it("shows the selected month's Themes with name, description and customers, the fewer-than-5 line and a Copy button", () => {
    const html = renderToStaticMarkup(<OtherQuestionsGrouped months={[november, october]} month="2026-11" filesHref="/en-US/settings/company/agents/chat/themes" />);
    const page = text(html);
    expect(page).toContain("Other questions, grouped");
    expect(page).toContain("Nov 2026");
    expect(page).toContain("Pillow sprays 9 customers Whether the shop sells a spray for pillows.");
    expect(page).toContain("Gift wrapping 6 customers Whether an order can be wrapped as a gift.");
    expect(page).toContain("240 questions from 131 customers; themes asked by fewer than 5 customers are not shown.");
    expect(page).not.toContain("Oct 2026");
    expect(page).not.toContain("1,204");
    expect(html).toContain('href="/en-US/settings/company/agents/chat/themes"');
    const buttons = [...html.matchAll(/<button[^>]*title="([^"]*)"[^>]*data-copy="([^"]*)"/g)];
    expect(buttons.map((b) => b[1])).toEqual(["Copy the themes of Nov 2026"]);
  });

  it("follows the month: a sampled month with no kept Theme has no Copy button, and a month with no row says so in one line", () => {
    const oct = text(renderToStaticMarkup(<OtherQuestionsGrouped months={[november, october]} month="2026-10" />));
    expect(oct).toContain("2,000 questions from 1,204 customers (a sample of 2,000); themes asked by fewer than 5 customers are not shown.");
    expect(oct).toContain("No theme was asked by 5 or more customers.");
    expect(oct).not.toContain("Pillow sprays");
    expect(renderToStaticMarkup(<OtherQuestionsGrouped months={[november, october]} month="2026-10" />)).not.toContain("data-copy");
    const dec = text(renderToStaticMarkup(<OtherQuestionsGrouped months={[november, october]} month="2026-12" />));
    expect(dec).toContain("Dec 2026 is not grouped. A month is grouped in the first week of the next, while AI replies are on.");
    expect(dec).not.toContain("Pillow sprays");
  });

  it("puts a month switcher on the Themes page, newest first, with the selected month marked", () => {
    const html = renderToStaticMarkup(<OtherQuestionsGrouped months={[october, november]} month="2026-10" switcher={{ path: "/en-US/settings/company/agents/chat/themes", anchor: "themes" }} />);
    const links = [...html.matchAll(/<a([^>]*)>([^<]*)<\/a>/g)].map((m) => [m[2], /href="([^"]*)"/.exec(m[1])![1].replaceAll("&amp;", "&"), /aria-current="true"/.test(m[1])]);
    expect(links).toEqual([
      ["Nov 2026", "/en-US/settings/company/agents/chat/themes?month=2026-11#themes", false],
      ["Oct 2026", "/en-US/settings/company/agents/chat/themes?month=2026-10#themes", true],
    ]);
  });

  it("copies one plain line per Theme and nothing else", () => {
    const html = renderToStaticMarkup(<OtherQuestionsGrouped months={[november]} month="2026-11" />);
    const copied = decode(/data-copy="([^"]*)"/.exec(html)![1]);
    expect(copied.split("\n")).toEqual([
      "Pillow sprays: Whether the shop sells a spray for pillows. (9 customers)",
      "Gift wrapping: Whether an order can be wrapped as a gift. (6 customers)",
    ]);
  });

  it("gives two stored themes with the same name different keys", () => {
    const same = { ...november, themes: [november.themes[0], { ...november.themes[0], description: "Second." }] };
    const keys: (string | null)[] = [];
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (!isValidElement(node)) return;
      const { type, props } = node as ReactElement<{ children?: unknown }>;
      if (type === "li") keys.push(node.key);
      if (typeof type === "function" && type.name === "ThemeMonthBlock") return walk((type as (p: unknown) => unknown)(props));
      walk(props.children);
    };
    walk(OtherQuestionsGrouped({ months: [same], month: "2026-11" }));
    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(2);
  });

  it("says when nothing is grouped yet or the themes could not be read", () => {
    expect(text(renderToStaticMarkup(<OtherQuestionsGrouped months={[]} month={null} />))).toContain("A month is grouped in the first week of the next");
    expect(text(renderToStaticMarkup(<OtherQuestionsGrouped months={null} month="2026-11" />))).toContain("The themes could not be read.");
  });
});
