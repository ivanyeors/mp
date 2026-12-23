import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { MyBooking } from "@/lib/appointments/my-bookings";
import type { OwnPillowView } from "@/lib/customer-pillow/view";
import { loadAccountHome, type HomeReaders } from "@/lib/account-home/load";
import type { AccountHomeData, HomePerson } from "@/lib/account-home/tiles";
import { cardUnits } from "@/lib/account-home/__tests__/pillow-year-sample";
import { AccountHome } from "../account-home";
import { PillowsTile } from "../pillows-tile";
import { LatestOrderTile, NextVisitTile } from "../visit-tiles";

vi.mock("@/components/customer-pillow/pillow-drawing", () => ({
  PillowXray: () => <div data-drawing="pillow" />,
}));

vi.mock("@/app/[lang]/account/actions", () => ({
  setMyAftercarePreference: vi.fn(),
  setMyMarketingEmail: vi.fn(),
  answerMyUnsubscribeReason: vi.fn(),
}));

const NOW = new Date("2026-12-18T11:00:00Z");

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&");

const view: OwnPillowView = {
  source: "order",
  size: "M",
  name: "Type-8a",
  orderNumber: "MP-10482",
  date: "2026-11-14",
  readjusted: false,
  placements: [{ section: "left", sub_section: "a", slot: 1, item_id: 7 }],
  items: [],
  colorOverrides: [],
  dimensionOverrides: undefined,
};

const people: HomePerson[] = [
  {
    key: "holder",
    name: null,
    pillow: { view, product: "Premium Mpillow", tier: "premium", arrivedOn: "2026-11-20", orderNumber: "MP-10482", orderItemId: "i-premium" },
    bolsters: [],
  },
  { key: "s-dad", name: "Dad", pillow: null, bolsters: [{ key: "i-bolster#1", arrivedOn: "2026-11-20", orderNumber: "MP-10482" }] },
];

const booking = (kind: MyBooking["kind"], over: Partial<MyBooking> = {}): MyBooking => ({
  eventId: "e1",
  kind,
  title: kind === "readjustment" ? "Re-adjustment" : "Customisation",
  detail: kind === "readjustment" ? "Premium Mpillow · Size M" : null,
  startsAt: "2027-01-05T06:30:00Z",
  endsAt: "2027-01-05T07:00:00Z",
  locationId: null,
  locationName: "Mpillow Studio",
  partySize: 1,
  visit: "studio",
  changeable: true,
  feeDueAtVisit: null,
  orderItemId: kind === "readjustment" ? "i-premium" : null,
  ...over,
});

const data: AccountHomeData = {
  points: {
    view: "live",
    available: 344,
    pending: [{ orderId: "o1", orderNumber: "MP-10482", points: 660, releaseAt: "2026-12-20T03:00:00Z" }],
    milestones: null,
  },
  pillows: { people, units: cardUnits(people), unnamed: null, names: ["Dad"], namesOrderNumber: "MP-10482" },
  visits: {
    next: booking("readjustment"),
    upcoming: [booking("readjustment")],
    readjustments: [{ on: "2027-01-05T06:30:00Z", detail: "Premium Mpillow · Size M", orderItemId: "i-premium" }],
    visitPoints: 50,
  },
  complimentary: {
    orderItemId: "i-premium",
    product: "Premium Mpillow",
    freeUntil: "2027-01-13",
    daysLeft: 26,
    windowDays: 60,
    freeVisits: 1,
    bookedFor: null,
  },
  latestOrder: {
    number: "MP-10482",
    stage: "delivered",
    lines: ["Premium Mpillow · Size M", "Mbolster"],
    paidAt: "2026-11-14T02:00:00Z",
    shippedAt: "2026-11-18T02:00:00Z",
    deliveredAt: "2026-11-20T03:00:00Z",
  },
  fit: {
    people: [
      {
        key: "holder",
        name: null,
        fittedAt: "2026-11-08T03:00:00Z",
        servicedBy: "Sophie",
        size: "M",
        measurements: [
          { letter: "A", label: "Shoulder length", icon: "/shoulder-length.svg", inches: 18.5 },
          { letter: "B", label: "Neck to back", icon: "/neck-to-back.svg", inches: 2.75 },
          { letter: "C", label: "Head to back", icon: "/head-to-back.svg", inches: 1.5 },
          { letter: "D", label: "Neck length", icon: "/neck-length.svg", inches: 3.5 },
        ],
      },
    ],
  },
  customisations: {
    results: [
      { id: "r1", title: "Premium Mpillow · Size M", forWhom: null, draft: false, state: "In production", createdAt: "2026-11-10T00:00:00Z", hasStatusPage: true },
    ],
    more: false,
  },
  settings: { googleLinked: true, aftercare: { email: true, whatsapp: false, phone: null }, marketing: "not_subscribed" },
};

const render = (d: AccountHomeData) =>
  renderToStaticMarkup(
    <AccountHome
      data={d}
      customer={{ firstName: "Jamie", name: "Jamie Lim", initials: "JL", contact: "owner@preview.local" }}
      locale="en-US"
      now={NOW}
    />,
  );

const MARKERS: Record<keyof AccountHomeData, string> = {
  points: 'data-tile="points"',
  pillows: 'data-tile="pillows"',
  visits: 'data-tile="next-visit"',
  complimentary: 'data-tile="complimentary"',
  latestOrder: 'data-tile="latest-order"',
  fit: 'data-tile="fit"',
  customisations: 'data-tile="customisations"',
  settings: "How you sign in",
};

describe("AccountHome", () => {
  it("shows every tile when every read works, with the greeting and the points pill", () => {
    const html = render(data);
    for (const marker of Object.values(MARKERS)) expect(html).toContain(marker);
    expect(html).toContain('data-tile="warranty"');
    expect(html).toContain('data-section="points-pill"');
    expect(text(html)).toContain("Good evening, Jamie");
    expect(text(html)).toContain("1,004 points");
  });

  it.each(Object.keys(MARKERS) as (keyof AccountHomeData)[])("hides the %s tile when its read throws, and renders the rest", async (broken) => {
    const readers = Object.fromEntries(
      Object.entries(data).map(([key, value]) => [key, key === broken ? () => Promise.reject(new Error("down")) : () => Promise.resolve(value)]),
    ) as HomeReaders;
    const log = vi.fn();
    const loaded = await loadAccountHome(readers, log);
    expect(loaded[broken]).toBeNull();
    expect(log).toHaveBeenCalledExactlyOnceWith(`[account/home] ${broken}`, "down");

    const html = render(loaded);
    expect(html).not.toContain(MARKERS[broken]);
    if (broken === "points") expect(html).not.toContain('data-section="points-pill"');
    for (const [key, marker] of Object.entries(MARKERS)) if (key !== broken) expect(html).toContain(marker);
  });

  it("leaves no box for a slot that is not filled, and places a filled one", () => {
    const empty = render(data);
    expect(empty).toMatch(/<section id="earn" class="[^"]*empty:hidden[^"]*"><\/section>/);
    const filled = renderToStaticMarkup(
      <AccountHome
        data={data}
        customer={{ firstName: "Jamie", name: "Jamie Lim", initials: "JL", contact: "" }}
        locale="en-US"
        now={NOW}
        upNext={<p>slot:upNext</p>}
        pointsMonthLine={<p>slot:pointsMonthLine</p>}
        sleepLog={<p>slot:sleepLog</p>}
        pillowYear={<p>slot:pillowYear</p>}
        careCalendar={<p>slot:careCalendar</p>}
        yourReviews={<p>slot:yourReviews</p>}
        washDay={<p>slot:washDay</p>}
      />,
    );
    const at = (s: string) => filled.indexOf(`slot:${s}`);
    expect(at("upNext")).toBeGreaterThan(filled.indexOf('id="today"'));
    expect(at("upNext")).toBeLessThan(filled.indexOf('id="pillows"'));
    expect(at("pointsMonthLine")).toBeGreaterThan(filled.indexOf('data-tile="points"'));
    expect(at("pointsMonthLine")).toBeLessThan(at("sleepLog"));
    expect(at("pillowYear")).toBeGreaterThan(filled.indexOf('id="earn"'));
    expect(at("careCalendar")).toBeGreaterThan(filled.indexOf('id="care"'));
    expect(at("yourReviews")).toBeGreaterThan(filled.indexOf('data-tile="customisations"'));
    expect(at("yourReviews")).toBeLessThan(filled.indexOf('id="settings"'));
    expect(at("washDay")).toBeGreaterThan(filled.indexOf('id="settings"'));
    expect(text(filled)).toContain("EarnCare");
    expect(text(empty)).not.toContain("Earn");
  });
});

describe("Next visit: a home visit", () => {
  it("is labelled Home visit where a studio's name goes", () => {
    const next = booking("customisation", { visit: "home", locationName: "Home visit" });
    const html = renderToStaticMarkup(
      <NextVisitTile visits={{ next, upcoming: [next], readjustments: [], visitPoints: 50 }} links={{ bookings: "/b", book: "/a" }} />,
    );
    expect(text(html)).toMatch(/Customisation.*2:30.*· Home visit/i);
  });
});

describe("Next visit: points for attending", () => {
  const tile = (kind: MyBooking["kind"], visitPoints: number) =>
    text(renderToStaticMarkup(<NextVisitTile visits={{ next: booking(kind), upcoming: [booking(kind)], readjustments: [], visitPoints }} links={{ bookings: "/b", book: "/a" }} />));

  it("shows +50 when you attend for a re-adjustment while visit points are on", () => {
    expect(tile("readjustment", 50)).toContain("+50 points when you attend");
    expect(tile("readjustment", 75)).toContain("+75 points when you attend");
  });

  it("shows no points for a customisation visit, or when visit points are 0", () => {
    expect(tile("customisation", 50)).not.toMatch(/\+\d|when you attend/);
    expect(tile("readjustment", 0)).not.toMatch(/\+\d|when you attend/);
  });
});

const LINKS = { bookings: "/b", book: "/a", care: "/c", terms: "/t" };

const cardIn = (html: string, key: string) => html.split(`data-person="${key}"`)[1]?.split("</article>")[0] ?? "";

describe("Your pillows", () => {
  const html = renderToStaticMarkup(<PillowsTile people={people} readjustmentOn={{}} links={LINKS} />);
  const card = (key: string) => cardIn(html, key);

  it("draws the pillow", () => {
    expect(card("holder")).toContain("data-xray");
    expect(card("holder")).toContain('data-drawing="pillow"');
  });

  it("never draws a bolster, and shows its 10-year fillings warranty", () => {
    const bolster = card("s-dad");
    expect(bolster).toContain("Mbolster");
    expect(bolster).not.toContain("data-xray");
    expect(bolster).not.toContain("data-drawing");
    expect(text(bolster)).toContain("10-year fillings warranty until 20 Nov 2036");
    expect(text(bolster)).toContain("No wash dates for an Mbolster");
  });

  it("shows the warranty on a bolster not delivered yet", () => {
    const waiting = renderToStaticMarkup(
      <PillowsTile
        people={[{ key: "s-dad", name: "Dad", pillow: null, bolsters: [{ key: "i#1", arrivedOn: null, orderNumber: "MP-1" }] }]}
        readjustmentOn={{}}
        links={LINKS}
      />,
    );
    expect(text(waiting)).toContain("10-year fillings warranty");
    expect(text(waiting)).toContain("from the day it is delivered");
  });

  it("lists every Mbolster of a person with no pillow, each with its warranty", () => {
    const two = renderToStaticMarkup(
      <PillowsTile
        people={[
          {
            key: "s-dad",
            name: "Dad",
            pillow: null,
            bolsters: [
              { key: "i-a#1", arrivedOn: "2026-11-20", orderNumber: "MP-10482" },
              { key: "i-b#1", arrivedOn: null, orderNumber: "MP-10600" },
            ],
          },
        ]}
        readjustmentOn={{}}
        links={LINKS}
      />,
    );
    const dad = cardIn(two, "s-dad");
    expect(dad).toContain('data-bolster="i-a#1"');
    expect(dad).toContain('data-bolster="i-b#1"');
    expect(dad.match(/data-section="bolster-warranty"/g)).toHaveLength(2);
    expect(text(dad)).toContain("2 Mbolsters");
    expect(text(dad)).toContain("Covered until 20 Nov 2036");
    expect(text(dad)).toContain("Order MP-10600");
    expect(text(dad)).toContain("from the day it is delivered");
    expect(dad).not.toContain("data-drawing");
  });

  it("gives an Mbolster under a pillow its warranty line, delivered or not", () => {
    const html = renderToStaticMarkup(
      <PillowsTile
        people={[
          {
            ...people[0]!,
            bolsters: [
              { key: "i-a#1", arrivedOn: "2026-11-20", orderNumber: "MP-10482" },
              { key: "i-b#1", arrivedOn: null, orderNumber: "MP-10600" },
            ],
          },
        ]}
        readjustmentOn={{}}
        links={LINKS}
      />,
    );
    expect(text(html)).toContain("10-year fillings warranty until 20 Nov 2036");
    expect(text(html)).toContain("10-year fillings warranty, from the day it is delivered");
  });
});

describe("Your pillows: booked re-adjustments", () => {
  const mum: HomePerson = {
    key: "s-mum",
    name: "Mum",
    pillow: {
      view: { ...view, size: "S", orderNumber: "MP-10217" },
      product: "Basic Mpillow",
      tier: "basic",
      arrivedOn: "2026-08-22",
      orderNumber: "MP-10217",
      orderItemId: "i-basic",
    },
    bolsters: [],
  };
  const home = (visits: NonNullable<AccountHomeData["visits"]>, who: HomePerson[] = people) =>
    render({ ...data, pillows: { ...data.pillows!, people: who, units: cardUnits(who) }, visits });

  it("shows the pillow's booking when a customisation visit comes first", () => {
    const html = home({
      next: booking("customisation", { startsAt: "2026-12-28T02:00:00Z" }),
      upcoming: [booking("customisation", { startsAt: "2026-12-28T02:00:00Z" }), booking("readjustment")],
      readjustments: [{ on: "2027-01-05T06:30:00Z", detail: "Premium Mpillow · Size M", orderItemId: "i-premium" }],
      visitPoints: 50,
    });
    expect(text(cardIn(html, "holder"))).toContain("Re-adjustment booked · Tue 5 Jan");
    expect(text(cardIn(html, "holder"))).not.toContain("Book a re-adjustment");
    expect(text(html.split('data-tile="next-visit"')[1] ?? "")).toContain("Customisation");
  });

  it("shows each pillow its own booking when two pillows are booked", () => {
    const html = home(
      {
        next: booking("readjustment"),
        upcoming: [booking("readjustment"), booking("readjustment", { eventId: "e2", startsAt: "2027-01-08T02:00:00Z", orderItemId: "i-basic" })],
        readjustments: [
          { on: "2027-01-05T06:30:00Z", detail: "Premium Mpillow · Size M", orderItemId: "i-premium" },
          { on: "2027-01-08T02:00:00Z", detail: "Basic Mpillow · Size S", orderItemId: "i-basic" },
        ],
        visitPoints: 50,
      },
      [people[0]!, mum],
    );
    expect(text(cardIn(html, "holder"))).toContain("Re-adjustment booked · Tue 5 Jan");
    expect(text(cardIn(html, "s-mum"))).toContain("Re-adjustment booked · Fri 8 Jan");
    expect(text(html)).not.toContain("Book a re-adjustment");
  });

  it("offers a booking to a pillow with none, the complimentary one where its window is open", () => {
    const html = home({ next: null, upcoming: [], readjustments: [], visitPoints: 50 }, [people[0]!, mum]);
    expect(text(cardIn(html, "holder"))).toContain("Complimentary re-adjustment until Wed 13 Jan · Book");
    expect(cardIn(html, "holder")).toContain("/en-sg/appointments?type=readjustment&amp;item=i-premium");
    expect(text(cardIn(html, "s-mum"))).toContain("Book a re-adjustment");
    expect(cardIn(html, "s-mum")).toContain("/en-sg/appointments?type=readjustment&amp;item=i-basic");
    expect(text(cardIn(html, "s-mum"))).not.toContain("Complimentary");
  });
});

describe("Latest order", () => {
  it.each([
    ["confirmed", "Confirmed"],
    ["processing", "Being made"],
    ["shipped", "On its way"],
    ["delivered", "Delivered"],
  ] as const)("gives a %s order the badge %s", (stage, badge) => {
    const html = renderToStaticMarkup(<LatestOrderTile order={{ ...data.latestOrder!, stage }} links={{ order: "/o", orders: "/os" }} />);
    expect(text(html.split("</h2>")[1]?.split("<h3")[0] ?? "")).toBe(badge);
  });
});

describe("Step into Explore", () => {
  const exploreSection = (html: string) => html.slice(html.indexOf('data-tile="explore"'), html.indexOf('id="settings"'));
  const phoneOrders = (html: string) => [...html.matchAll(/max-lg:order-(\d+)/g)].map((m) => Number(m[1]));

  it("links to Explore after Orders & visits and above Settings", () => {
    const html = render(data);
    const card = exploreSection(html);
    expect(html.indexOf('id="orders-visits"')).toBeGreaterThan(-1);
    expect(html.indexOf('data-tile="explore"')).toBeGreaterThan(html.indexOf('id="orders-visits"'));
    expect(html.indexOf('data-tile="explore"')).toBeLessThan(html.indexOf('id="settings"'));
    expect(card).toContain('href="/en-sg/explore"');
    expect(text(card)).toContain("Step into Explore");
    expect(text(card)).toContain("A quiet island by the sea. The sky there follows yours.");
    expect(card).toContain('alt=""');
    expect(card.match(/<a /g)).toHaveLength(1);
  });

  it("says only its title and body, nothing of what waits on the island", () => {
    const visible = text(render(data).match(/<section data-tile="explore"[^>]*>(.*?)<\/section>/)?.[1] ?? "");
    expect(visible).toBe("Step into ExploreA quiet island by the sea. The sky there follows yours.");
    expect(visible).not.toMatch(/sheep|stars?|play|catch/i);
  });

  it("comes after Orders & visits and before Settings on phones too", () => {
    const html = render(data);
    const explore = html.match(/data-tile="explore" class="[^"]*max-lg:order-(\d+)/)?.[1];
    const settings = html.match(/id="settings"[^>]*class="[^"]*max-lg:order-(\d+)/)?.[1];
    const ordersVisits = html.match(/id="orders-visits"[^>]*class="[^"]*max-lg:order-(\d+)/)?.[1];
    expect([Number(ordersVisits), Number(explore), Number(settings)]).toEqual([9, 10, 11]);
    expect(Math.max(...phoneOrders(html.slice(0, html.indexOf('data-tile="explore"'))))).toBeLessThan(10);
  });

  it("shows for a Customer whose tiles are all empty, linked to their locale", () => {
    const html = renderToStaticMarkup(
      <AccountHome
        data={{ points: null, pillows: null, visits: null, complimentary: null, latestOrder: null, fit: null, customisations: null, settings: null }}
        customer={{ firstName: null, name: "", initials: "", contact: "" }}
        locale="zh-CN"
        now={NOW}
      />,
    );
    expect(exploreSection(html)).toContain('href="/zh-sg/explore"');
    expect(html).not.toContain('href="#explore"');
  });
});
