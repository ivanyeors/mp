import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { DocArticle } from "@/components/settings/doc-article";
import { RULES } from "@/lib/star-catch/rules";
import { BOARD_LIMIT, GUEST_COOKIE_MAX_AGE_S } from "@/lib/star-catch/server";
import { buildStars } from "@/lib/star-catch/schedule";
import { ADMIN_GUIDES } from "../guides";
import { starCatchGuideSections } from "../star-catch";
import type { DocBlock } from "../types";

const textOf = (b: DocBlock) =>
  "text" in b ? b.text : "items" in b ? b.items.map((i) => (typeof i === "string" ? i : i.label)).join(" ") : "rows" in b ? [...b.head, ...b.rows.flat()].join(" ") : "";

describe("Star catch guide", () => {
  const sections = starCatchGuideSections();
  const words = sections.flatMap((s) => s.blocks).map(textOf).join(" ");
  const section = (id: string) => sections.find((s) => s.id === id)!.blocks.map(textOf).join(" ");
  const table = (id: string) => sections.find((s) => s.id === id)!.blocks.find((b) => b.kind === "table") as Extract<DocBlock, { kind: "table" }>;

  it("runs what → money → round → stars → combo → bonus → board → guests → fair → staff, and is listed", () => {
    expect(sections.map((s) => s.id)).toEqual(["what", "money", "round", "stars", "combo", "bonus", "board", "guests", "fair", "staff"]);
    expect(ADMIN_GUIDES.map((g) => g.slug)).toContain("star-catch");
  });

  it("says, second and plainly, that stardust earns no Points, no money off and no prize", () => {
    const money = section("money");
    expect(sections[1].heading).toBe("Stardust is not Points and has no money value");
    expect(money).toContain("never turned into Mpillow Points");
    expect(money).toContain("never takes money off");
    expect(money).toContain("There are no prizes, vouchers, discount codes or draws");
    expect(money).toContain("ADR 0071");
    expect(ADMIN_GUIDES.find((g) => g.slug === "star-catch")!.summary).toContain("no Points and no money off");
  });

  it("reads what each star is worth, how many fall and how long they stay from the game's rules", () => {
    const rows = table("stars").rows;
    expect(rows.map((r) => [r[0], r[1], r[2]])).toEqual([
      ["Star", "About 80", String(RULES.kinds.star.value)],
      ["Gold star", String(RULES.spawn.gold.windows.length), String(RULES.kinds.gold.value)],
      ["Rainbow shooting star", String(RULES.spawn.rainbow.windows.length), String(RULES.kinds.rainbow.value)],
      ["Turquoise star", String(RULES.spawn.turquoise.windows.length), `${RULES.kinds.turquoise.value} per tap`],
    ]);
    expect(rows[2][3]).toContain(`${RULES.spawn.rainbow.lifeMs[0] / 1000} to ${RULES.spawn.rainbow.lifeMs[1] / 1000} s`);
    expect(rows[3][3]).toContain(`takes ${RULES.kinds.turquoise.hits} taps`);
    for (const field of ["wide", "tall"] as const) {
      for (let seed = 1; seed < 200; seed += 7) {
        const stars = buildStars(RULES, seed * 2654435761, field).filter((s) => s.kind === "star").length;
        expect(Math.abs(stars - 80)).toBeLessThanOrEqual(8);
      }
    }
  });

  it("lays out the combo steps and the bonuses from the rules", () => {
    expect(table("combo").rows).toEqual([
      ["0 to 4", "×1"],
      ["5 to 11", "×2"],
      ["12 to 20", "×3"],
      ["21 to 31", "×4"],
      ["32 or more", "×5"],
    ]);
    expect(section("combo")).toContain("from ×5 to ×4, and from ×2 back to nothing");
    expect(section("combo")).toContain(`taps in the next ${RULES.combo.emptyLockMs / 1000} s do not count`);
    const bonus = table("bonus").rows;
    expect(bonus[0][1]).toContain(`For the next ${RULES.rush.ms / 1000} s`);
    expect(bonus[1][2]).toBe("20 for every point of aim above 60% (up to 800 at 100%)");
    expect(bonus[2]).toEqual(["Rainbow sweep", "All 4 rainbow shooting stars caught in one round. Added at the end of the round.", "1,000"]);
  });

  it("states the board's size, its week, who is left off, and how long a guest's rounds are kept", () => {
    expect(section("board")).toContain(`Visitors see the top ${BOARD_LIMIT}.`);
    expect(section("board")).toContain("every Monday at 00:00, Singapore time");
    expect(section("board")).toContain("Staff and approved partner accounts");
    expect(section("guests")).toContain(`kept on their browser for ${GUEST_COOKIE_MAX_AGE_S / 86400} days`);
    expect(words).toContain("no X to close");
    expect(words).toContain("there is no How to play");
  });

  it("links to the Star catch tab of Analytics and the Points guide, with the locale", () => {
    const html = renderToStaticMarkup(createElement(DocArticle, { sections, to: (href: string) => `/en-sg${href}` }));
    expect(html).toContain('href="/en-sg/settings/analytics?tab=star-catch"');
    expect(html).toContain('href="/en-sg/settings/docs/points"');
    expect(html).toContain('href="#money"');
  });
});
