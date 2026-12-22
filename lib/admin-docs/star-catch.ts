import { STAFF_BOARD_LIMIT } from "@/lib/analytics/star-catch-shape";
import { COPY, ERRORS } from "@/components/explore/star-catch/copy";
import { RULES, type StarKind } from "@/lib/star-catch/rules";
import { BOARD_LIMIT, GUEST_COOKIE_MAX_AGE_S } from "@/lib/star-catch/server";
import type { DocGuide, DocSection } from "./types";

export const STAR_CATCH_GUIDE: DocGuide = {
  slug: "star-catch",
  title: "Star catch, the game on Explore",
  summary:
    "The hidden game behind the sheep on the Explore page: how a round plays, how stardust is counted, the leaderboard, how it stays fair, and what Staff can see. Stardust earns no Points and no money off.",
  updated: "21 December 2026",
};

const ANALYTICS = { label: "Analytics → Star catch", href: "/settings/analytics?tab=star-catch" };
const POINTS = { label: "Mpillow Points guide", href: "/settings/docs/points" };

const seconds = (ms: number) => `${(ms / 1000).toLocaleString("en-SG", { maximumFractionDigits: 2 })} s`;
const span = ([a, b]: readonly [number, number]) => `${seconds(a).replace(" s", "")} to ${seconds(b)}`;
const count = (v: number) => v.toLocaleString("en-SG");
const perRound = (kind: Exclude<StarKind, "star">) => RULES.spawn[kind].windows.length;
const KIND_NAME: Record<StarKind, string> = { star: "Star", gold: "Gold star", rainbow: "Rainbow shooting star", turquoise: "Turquoise star" };

export function starCatchGuideSections(): DocSection[] {
  const k = RULES.kinds;
  const steps = RULES.combo.steps;
  const rush = RULES.rush;
  const b = RULES.bonus;
  const rainbows = perRound("rainbow");
  const maxSteady = b.steadyPer * (100 - b.steadyFloorPct);
  const guestDays = Math.round(GUEST_COOKIE_MAX_AGE_S / 86400);

  return [
    {
      id: "what",
      heading: "What it is",
      blocks: [
        {
          kind: "p",
          text: `Star catch is a small game hidden on the Explore page. Tapping the sheep on the island (or, from the keyboard, the visually hidden "${COPY.sheepButton}" button) writes a short poem in the middle of the sky with a Start button under it. A round lasts ${seconds(RULES.durationMs).replace(" s", "")} seconds: tap the stars as they fall and the sheep pulls them into its wool. What a round earns is called stardust.`,
        },
        {
          kind: "list",
          items: [
            "Nothing on the page says there is a game until the sheep is tapped, and there is no How to play: visitors learn the rules by playing. Do not add a banner, headline or how-to.",
            "Tapping anywhere away from the poem, or from the leaderboard, fades it off. There is no X to close either; a keyboard user still has a Close button, and Escape.",
            "The leaderboard sits on the left of the scene with no card around it, with This week and All time tabs.",
            "Anyone can play, signed in or not. Only signed-in Customers go on the leaderboard (see below).",
          ],
        },
      ],
    },
    {
      id: "money",
      heading: "Stardust is not Points and has no money value",
      blocks: [
        {
          kind: "p",
          text: "For now, nobody can earn anything with this game that is worth money. Stardust is a score and nothing more.",
        },
        {
          kind: "list",
          items: [
            "Stardust is never turned into Mpillow Points, and it never takes money off an order, a customisation or anything else. Nothing in the game reads or writes the points ledger or any payment.",
            "There are no prizes, vouchers, discount codes or draws for a place on the leaderboard. The most a top player gets is their name at the top.",
            "Do not promise a reward for stardust to a customer, in a post or in a campaign. Giving stardust any value would make every cheat a payout, so it needs a new decision first (ADR 0071), and then a change to the game and to this guide.",
            "Customers' Points are earned on what they pay for; see the Points guide.",
          ],
        },
        { kind: "links", items: [POINTS] },
      ],
    },
    {
      id: "round",
      heading: "How a round goes",
      blocks: [
        {
          kind: "steps",
          items: [
            "The visitor taps the sheep. It walks to the middle of the island, and the poem is written into the sky letter by letter, in the middle of the screen.",
            `Start appears under the poem once it is written. A returning player also sees their best ("${COPY.invite.best(1390)}") and a Leaderboard link.`,
            `Start counts in with "${COPY.start.ready}", then "${COPY.start.go}", and the ${seconds(RULES.durationMs).replace(" s", "")} seconds run.`,
            "Stars fall across the sky. Each tap catches the star under it, if there is one.",
            "The game's music fades in when the round starts. When it ends, the page's own music fades back in: one track by day, another by night. The speaker button turns all of it off, and the browser remembers that choice.",
            `At the end the screen says "${COPY.finish.counting}" while the server checks the round, then the result shows the total, the stars caught of each kind, the best combo, any bonus, and the place this week.`,
            "From the result: Play again, or the Leaderboard.",
          ],
        },
        {
          kind: "note",
          text: `A phone held sideways is asked to turn upright ("${COPY.invite.upright}"): the round is played in portrait on a phone.`,
        },
      ],
    },
    {
      id: "stars",
      heading: "What falls, and what each is worth",
      blocks: [
        {
          kind: "table",
          head: ["What", "In a round", "Stardust per catch", "What is special about it"],
          rows: [
            [KIND_NAME.star, "About 80", count(k.star.value), "The easy one. They come more often, and stay up for less time, as the round goes on."],
            [
              KIND_NAME.gold,
              count(perRound("gold")),
              count(k.gold.value),
              `Rare. On screen for ${span(RULES.spawn.gold.lifeMs)}, with a ${seconds(k.gold.cueMs)} cue just before it appears. Catching one jumps the combo straight to its next step.`,
            ],
            [
              KIND_NAME.rainbow,
              count(rainbows),
              count(k.rainbow.value),
              `Very hard. On screen for only ${span(RULES.spawn.rainbow.lifeMs)}, with a ${seconds(k.rainbow.cueMs)} cue before it appears. Catching one starts a Rainbow rush.`,
            ],
            [
              KIND_NAME.turquoise,
              count(perRound("turquoise")),
              `${count(k.turquoise.value)} per tap`,
              `Big and slow: it stays ${span(RULES.spawn.turquoise.lifeMs)} and takes ${count(k.turquoise.hits)} taps to catch. Every tap on it earns stardust and adds to the combo, and the player keeps what they tapped if it gets away.`,
            ],
          ],
        },
        {
          kind: "list",
          items: [
            "Every catch is worth its stardust times the combo, and twice that during a Rainbow rush.",
            `When one tap could catch two things, the rarer one is caught: rainbow, then gold, then a star, then the turquoise star.`,
            "A star that falls past is simply gone. It never breaks the combo.",
          ],
        },
      ],
    },
    {
      id: "combo",
      heading: "The combo",
      blocks: [
        {
          kind: "p",
          text: "The combo counts catches in a row and multiplies every catch:",
        },
        {
          kind: "table",
          head: ["Catches in a row", "Each catch is worth"],
          rows: [["0 to " + (steps[0] - 1), "×1"], ...steps.map((s, i) => [`${s}${i === steps.length - 1 ? " or more" : ` to ${steps[i + 1] - 1}`}`, `×${i + 2}`])],
        },
        {
          kind: "list",
          items: [
            `A tap on empty sky drops the combo one step (from ×${steps.length + 1} to ×${steps.length}, and from ×2 back to nothing), and taps in the next ${seconds(RULES.combo.emptyLockMs)} do not count.`,
            `A tap that only just misses a rainbow star (within ${RULES.nearFactor} times its reach) shows "${COPY.call.near}" and does not count as empty sky, so the combo survives.`,
            "A gold star moves the combo up to its next step at once.",
          ],
        },
      ],
    },
    {
      id: "bonus",
      heading: "Rainbow rush and the bonuses",
      blocks: [
        {
          kind: "table",
          head: ["Bonus", "How it is earned", "Worth"],
          rows: [
            ["Rainbow rush", `Catch a rainbow shooting star. For the next ${seconds(rush.ms)}, every catch counts double.`, `×${rush.times}, on top of the combo`],
            [
              "Steady aim",
              `At least ${b.steadyMinCatches} stars hit, with an aim above ${b.steadyFloorPct}%: the stars hit, out of the stars hit plus the taps on empty sky. Added at the end of the round.`,
              `${b.steadyPer} for every point of aim above ${b.steadyFloorPct}% (up to ${count(maxSteady)} at 100%)`,
            ],
            ["Rainbow sweep", `All ${rainbows} rainbow shooting stars caught in one round. Added at the end of the round.`, count(b.sweep)],
          ],
        },
        {
          kind: "p",
          text: "The round's total is every catch, plus Steady aim, plus the Rainbow sweep. When a rainbow star gets away, the result says roughly how much stardust went with it.",
        },
      ],
    },
    {
      id: "board",
      heading: "The leaderboard",
      blocks: [
        {
          kind: "list",
          items: [
            "Each player's best round, once. Two equal totals: the one finished first ranks higher.",
            "This week starts every Monday at 00:00, Singapore time. All time is every round still kept.",
            `Visitors see the top ${BOARD_LIMIT}. A player below that sees their own place under the list, with how much more stardust passes the name above them.`,
            "Names are a first name and the first letter of the last name (Priya N.), as the player saved it. A player with no first name is asked for one after a round, and that also saves it to their account.",
            "A player can hide themselves from the board, and show themselves again, from the board itself.",
          ],
        },
        {
          kind: "p",
          text: "These never appear on the leaderboard, though they can play:",
        },
        {
          kind: "list",
          items: [
            "Guests, until they sign in (see the next section).",
            "Customers with no usable first name, until they add one.",
            "Customers who hid themselves, and Customers Staff blocked.",
            `Staff and approved partner accounts. After a round they are told "${COPY.result.notCustomer}"`,
            "Rounds the fairness checks flagged, and rounds played under older rules of the game.",
          ],
        },
      ],
    },
    {
      id: "guests",
      heading: "Playing signed out",
      blocks: [
        {
          kind: "list",
          items: [
            `A guest's rounds are kept on their browser for ${guestDays} days.`,
            "After any round that earned stardust, the result shows the place it would take this week and offers to email a sign-in code. Once they sign in on that browser, their rounds move to their account and their best goes on the board.",
            `Rounds nobody claims are deleted after ${guestDays} days.`,
          ],
        },
      ],
    },
    {
      id: "fair",
      heading: "How it stays fair",
      blocks: [
        {
          kind: "list",
          items: [
            "The server draws each round's stars when it starts. The browser sends back only the taps, and the server plays them again to work out the total. A total sent by the browser is never trusted.",
            `A round has to be sent back in time, and at most ${count(RULES.maxTaps)} taps count in one round.`,
            "Checks look for play no person can do (every tap dead centre, catches the instant a star appears, taps on a perfect beat). A flagged round still shows its result to the player, but is kept off the leaderboard.",
            `Starting a great many rounds in a short time, from one browser, account or network, gets "${ERRORS.rest.title}" for a few minutes.`,
            "No IP address, browser details or name is stored with a round.",
          ],
        },
      ],
    },
    {
      id: "staff",
      heading: "What Staff can see and do",
      blocks: [
        {
          kind: "list",
          items: [
            `Analytics → Star catch shows how much the game is played this week and of all time, how many rounds the board leaves out, and the leaderboard as visitors see it, to the top ${STAFF_BOARD_LIMIT}. With the Customers permission, a name opens the Customer.`,
            "To keep a Customer off the board (a rude name, a bot), ask engineering to add them to the block list: there is no button for it yet. They can still play.",
            `The game can be switched off, also by engineering only (the site setting star_catch_enabled). While it is off, Start says "${ERRORS.off.title}"`,
            "A Customer's rounds are kept 35 days, apart from their best, which stays.",
          ],
        },
        { kind: "links", items: [ANALYTICS] },
      ],
    },
  ];
}
