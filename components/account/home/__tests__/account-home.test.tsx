import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { MyBooking } from "@/lib/appointments/my-bookings";
import type { OwnPillowView } from "@/lib/customer-pillow/view";
import { loadAccountHome, type HomeReaders } from "@/lib/account-home/load";
import type { AccountHomeData, HomePerson } from "@/lib/account-home/tiles";
import { AccountHome } from "../account-home";
import { PillowsTile } from "../pillows-tile";
import { NextVisitTile } from "../visit-tiles";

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
    pillow: { view, product: "Premium Mpillow", tier: "premium", arrivedOn: "2026-11-20", orderNumber: "MP-10482" },
    bolsters: [],
  },
  { key: "s-dad", name: "Dad", pillow: null, bolsters: [{ key: "i-bolster#1", arrivedOn: "2026-11-20", orderNumber: "MP-10482" }] },
];

const booking = (kind: MyBooking["kind"]): MyBooking => ({
  eventId: "e1",
  kind,
  title: kind === "readjustment" ? "Re-adjustment" : "Customisation",
  detail: "Premium Mpillow · Size M",
  startsAt: "2027-01-05T06:30:00Z",
  endsAt: "2027-01-05T07:00:00Z",
  locationId: null,
  locationName: "Mpillow Studio",
  partySize: 1,
  changeable: true,
  feeDueAtVisit: null,
});

const data: AccountHomeData = {
  points: {
    view: "live",
    available: 344,
    pending: [{ orderId: "o1", orderNumber: "MP-10482", points: 660, releaseAt: "2026-12-20T03:00:00Z" }],
    milestones: null,
  },
  pillows: { people, unnamed: null, names: ["Dad"], namesOrderNumber: "MP-10482" },
  visits: { next: booking("readjustment"), visitPoints: 50 },
  complimentary: { product: "Premium Mpillow", freeUntil: "2027-01-13", daysLeft: 26, windowDays: 60, freeVisits: 1, bookedFor: null },
  latestOrder: {
    number: "MP-10482",
    status: "delivered",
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

describe("Next visit: points for attending", () => {
  const tile = (kind: MyBooking["kind"], visitPoints: number) =>
    text(renderToStaticMarkup(<NextVisitTile visits={{ next: booking(kind), visitPoints }} links={{ bookings: "/b", book: "/a" }} />));

  it("shows +50 when you attend for a re-adjustment while visit points are on", () => {
    expect(tile("readjustment", 50)).toContain("+50 points when you attend");
    expect(tile("readjustment", 75)).toContain("+75 points when you attend");
  });

  it("shows no points for a customisation visit, or when visit points are 0", () => {
    expect(tile("customisation", 50)).not.toMatch(/\+\d|when you attend/);
    expect(tile("readjustment", 0)).not.toMatch(/\+\d|when you attend/);
  });
});

describe("Your pillows", () => {
  const html = renderToStaticMarkup(<PillowsTile people={people} readjustment={null} links={{ bookings: "/b", book: "/a", care: "/c", terms: "/t" }} />);
  const card = (key: string) => html.split(`data-person="${key}"`)[1]?.split("</article>")[0] ?? "";

  it("draws the pillow", () => {
    expect(card("holder")).toContain("data-xray");
    expect(card("holder")).toContain('data-drawing="pillow"');
  });

  it("never draws a bolster, and shows its 10-year fillings warranty", () => {
    const bolster = card("s-dad");
    expect(bolster).toContain("Mbolster");
    expect(bolster).not.toContain("data-xray");
    expect(bolster).not.toContain("data-drawing");
    expect(text(bolster)).toContain("10-year fillings warranty");
    expect(text(bolster)).toContain("Covered until 20 Nov 2036");
  });

  it("shows the warranty on a bolster not delivered yet", () => {
    const waiting = renderToStaticMarkup(
      <PillowsTile
        people={[{ key: "s-dad", name: "Dad", pillow: null, bolsters: [{ key: "i#1", arrivedOn: null, orderNumber: "MP-1" }] }]}
        readjustment={null}
        links={{ bookings: "/b", book: "/a", care: "/c", terms: "/t" }}
      />,
    );
    expect(text(waiting)).toContain("10-year fillings warranty");
    expect(text(waiting)).toContain("from the day it is delivered");
  });
});
