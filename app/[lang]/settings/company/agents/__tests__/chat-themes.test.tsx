import { isValidElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { THEME_MONTHS_SHOWN, type ThemeMonth } from "@/lib/support/chat-themes";
import { groupTopicMonths, type TopicMonthRow } from "@/lib/support/chat-topic-months";

vi.mock("../copy-button", () => ({
  CopyButton: ({ text, label, children }: { text: string; label: string; children?: unknown }) => (
    <button type="button" title={label} data-copy={text}>
      {children as string}
    </button>
  ),
}));

const { OtherQuestionsGrouped } = await import("../chat-themes");
const { TopicsSection } = await import("../chat-topics");
const { monthsNewestFirst, pickMonth } = await import("../month-switcher");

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

  it("follows the month: a month with no kept Theme (here a sampled one) has no Copy button, and a month with no row says so in one line", () => {
    const oct = text(renderToStaticMarkup(<OtherQuestionsGrouped months={[november, october]} month="2026-10" />));
    expect(oct).toContain("2,000 questions from 1,204 customers (a sample of 2,000); themes asked by fewer than 5 customers are not shown.");
    expect(oct).toContain("No theme was asked by 5 or more customers.");
    expect(oct).not.toContain("Pillow sprays");
    expect(renderToStaticMarkup(<OtherQuestionsGrouped months={[november, october]} month="2026-10" />)).not.toContain("data-copy");
    const dec = text(renderToStaticMarkup(<OtherQuestionsGrouped months={[november, october]} month="2026-12" />));
    expect(dec).toContain("Dec 2026 is not grouped. A month is grouped in the first week of the next, while AI replies are on.");
    expect(dec).not.toContain("Pillow sprays");
  });

  it("offers Copy for a sampled month that kept Themes: issue 18 withholds Copy only when no Theme was kept", () => {
    const sampled: ThemeMonth = { ...november, month: "2026-09", sampled: true };
    const html = renderToStaticMarkup(<OtherQuestionsGrouped months={[sampled]} month="2026-09" />);
    expect(text(html)).toContain("(a sample of 2,000)");
    expect([...html.matchAll(/title="([^"]*)"[^>]*data-copy/g)].map((b) => b[1])).toEqual(["Copy the themes of Sept 2026"]);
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

const topicRows = (month: string, delivery: number, tagged: number): TopicMonthRow[] => [
  { month: `${month}-01`, kind: "topic", key: "delivery", messages: delivery, chats: delivery },
  { month: `${month}-01`, kind: "total", key: "customer_messages", messages: 50, chats: 30 },
  { month: `${month}-01`, kind: "total", key: "tagged", messages: tagged, chats: tagged },
];
const ROUTER = "/en-US/settings/company/agents/chat/router";
const section = (props: Partial<Parameters<typeof TopicsSection>[0]>) => renderToStaticMarkup(<TopicsSection months={[]} path={ROUTER} {...props} />);
const switcherMonths = (html: string) => [...html.matchAll(/<a[^>]*href="[^"]*\?month=([\d-]+)#topics"[^>]*>/g)].map((m) => m[1]);

describe("Topics section around the Themes block", () => {
  it("still shows the selected month's Themes when the topic figures could not be read", () => {
    const page = text(section({ months: null, themeMonths: [november, october] }));
    expect(page).toContain("The topic figures could not be read.");
    expect(page).toContain("Other questions, grouped");
    expect(page).toContain("Pillow sprays 9 customers");
  });

  it("says the Themes could not be read when there are no topic months and the Themes read failed", () => {
    const page = text(section({ months: [], themeMonths: null }));
    expect(page).toContain("No month counted yet.");
    expect(page).toContain("The themes could not be read.");
  });

  it("keeps the Themes heading and its link when both reads are empty", () => {
    const html = section({ months: [], themeMonths: [], themesHref: "/en-US/settings/company/agents/chat/themes" });
    expect(text(html)).toContain("Other questions, grouped");
    expect(text(html)).toContain("How they are grouped");
    expect(html).toContain('href="/en-US/settings/company/agents/chat/themes"');
  });

  it("leaves the share out of the spoken row when no message was tagged", () => {
    const html = section({ months: groupTopicMonths(topicRows("2026-12", 3, 0)) });
    expect(text(html)).toContain("Delivery 3 messages 3 chats –");
    expect(html).not.toContain('<span class="sr-only"> of tagged messages</span>');
    expect(html).toContain('<span aria-hidden="true">–</span>');
  });
});

describe("Which months the switcher offers", () => {
  const sevenMonths = ["2026-12", "2026-11", "2026-10", "2026-09", "2026-08", "2026-07", "2026-06"];
  const themesFor = (month: string): ThemeMonth => ({ ...november, month, themes: [{ ...november.themes[0], name: `Theme of ${month}` }] });

  it("offers only the newest months that both reads return, so an older ?month falls back to the newest", () => {
    expect(THEME_MONTHS_SHOWN).toBe(6);
    const months = groupTopicMonths(sevenMonths.flatMap((m, i) => topicRows(m, 10 + i, 20)));
    const themeMonths = sevenMonths.slice(0, THEME_MONTHS_SHOWN).map(themesFor);
    const html = section({ months, themeMonths });
    expect(switcherMonths(html)).toEqual(sevenMonths.slice(0, 6));
    const seventh = text(section({ months, themeMonths, month: "2026-06" }));
    expect(seventh).toContain("Theme of 2026-12");
    expect(seventh).not.toContain("is not grouped");
    expect(seventh).not.toContain("Jun 2026");
    for (const m of sevenMonths.slice(0, 6)) expect(text(section({ months, themeMonths, month: m })), m).toContain(`Theme of ${m}`);
  });

  it("caps the shared month list and takes only a single ?month value", () => {
    expect(monthsNewestFirst(sevenMonths.map((month) => ({ month })))).toEqual(sevenMonths.slice(0, 6));
    expect(pickMonth(["2026-12", "2026-11"], "2026-11")).toBe("2026-11");
    expect(pickMonth(["2026-12", "2026-11"], ["2026-11", "x"])).toBe("2026-12");
    expect(pickMonth(["2026-12", "2026-11"], ["2026-11", "2026-11"])).toBe("2026-12");
  });
});
