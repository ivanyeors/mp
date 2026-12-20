// @vitest-environment jsdom
import type { ReactNode } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PillowYearRead } from "@/lib/account-home/pillow-year";
import { dadTwoLines, giftPillow, linkedMum, sharedLine } from "@/lib/account-home/__tests__/people-sample";
import type { AccountHomeData } from "@/lib/account-home/tiles";

vi.mock("@/app/[lang]/account/activity-actions", () => ({ markWashDone: vi.fn(), setWashDay: vi.fn() }));
vi.mock("@/app/[lang]/account/actions", () => ({ setMyAftercarePreference: vi.fn(), setMyMarketingEmail: vi.fn(), answerMyUnsubscribeReason: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/customer-pillow/pillow-drawing", () => ({ PillowXray: () => <div data-drawing="pillow" /> }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { AccountHome } = await import("../account-home");
const { pillowYearSlot } = await import("../pillow-year");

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
});

function renderHome({ read, data }: { read: PillowYearRead; data: Pick<AccountHomeData, "points" | "visits" | "pillows" | "complimentary"> }) {
  const home: AccountHomeData = { ...data, latestOrder: null, fit: null, customisations: null, settings: null };
  act(() =>
    root.render(
      <AccountHome
        data={home}
        customer={{ firstName: "Alex", name: "Alex Lim", initials: "AL", contact: "owner@preview.local" }}
        locale="en-US"
        now={new Date("2026-12-18T11:00:00Z")}
        pillowYear={pillowYearSlot(read, home, "en-US")}
      />,
    ),
  );
}

const shown = (el: Element) => !el.closest(".hidden");
const visible = (selector: string) => [...host.querySelectorAll(selector)].filter(shown);
const words = (el: Element | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const chip = (label: string) =>
  [...host.querySelectorAll<HTMLButtonElement>('[data-section="showing"] button')].find((b) => words(b) === label || words(b).endsWith(label))!;
const rows = () => visible('[data-tile="pillow-year"] [data-row]').map((r) => r.getAttribute("data-row"));
const nextVisit = () => visible('[data-tile="next-visit"]').map(words);
const card = (key: string) => words(visible(`[data-person="${key}"]`)[0]);
const complimentaryTiles = () => visible('[data-tile="complimentary"]');

describe("visits narrowed to a person by the order lines they hold", () => {
  it("shows Mum, whose card is the re-adjusted link, her attended visit, next visit, booked line and review prompt", () => {
    renderHome(linkedMum());
    expect(card("s-mum")).toContain("Re-adjustment booked · Fri 8 Jan");
    act(() => chip("Mum").click());
    expect(rows()).toEqual(expect.arrayContaining(["visit:v-mum", "booking:e-mum", "write-review:p-basic"]));
    expect(nextVisit()).toHaveLength(1);
    expect(nextVisit()[0]).toContain("For Mum's Basic Mpillow · Size S.");
    expect(card("s-mum")).toContain("Re-adjustment booked · Fri 8 Jan");
  });

  it("shows a person who holds two lines the visit on the line their card did not pick", () => {
    renderHome(dadTwoLines());
    act(() => chip("Dad").click());
    expect(rows()).toContain("booking:e-dad-s");
    expect(nextVisit()[0]).toContain("For Dad's Basic Mpillow · Size S.");
    expect(card("s-dad")).toContain("Re-adjustment booked · Tue 12 Jan");
  });

  it("gives a visit on a line You and Dad share to You, on unit 1, and tells Dad nothing", () => {
    renderHome(sharedLine("holder"));
    expect(nextVisit()[0]).toContain("For your Premium Mpillow · Size M.");
    expect(card("holder")).toContain("Re-adjustment booked · Tue 5 Jan");
    expect(card("s-dad")).not.toContain("Re-adjustment booked");

    act(() => chip("Dad").click());
    expect(rows()).not.toContain("booking:e1");
    expect(nextVisit()[0]).toContain("Nothing booked yet");
    expect(card("s-dad")).not.toContain("Re-adjustment booked");

    act(() => chip("You").click());
    expect(rows()).toContain("booking:e1");
    expect(nextVisit()[0]).toContain("For your Premium Mpillow · Size M.");
  });

  it("names Dad, on unit 1, for that visit, and You get none", () => {
    renderHome(sharedLine("s-dad"));
    expect(nextVisit()[0]).toContain("For Dad's Premium Mpillow · Size M.");
    expect(card("s-dad")).toContain("Re-adjustment booked · Tue 5 Jan");
    expect(card("holder")).not.toContain("Re-adjustment booked");
    act(() => chip("You").click());
    expect(rows()).not.toContain("booking:e1");
    expect(nextVisit()[0]).toContain("Nothing booked yet");
  });

  it.each([
    ["before", false],
    ["after", true],
  ])("shows the complimentary visit of a pillow bought for someone else, not yet answered, under Everyone only, %s it arrives", (_when, delivered) => {
    renderHome(giftPillow(delivered));
    expect(card("holder")).toContain("Book a re-adjustment");
    expect(complimentaryTiles()).toHaveLength(1);
    expect(rows()).toContain("complimentary");
    expect(card("holder")).not.toContain("Complimentary re-adjustment until");

    act(() => chip("You").click());
    expect(complimentaryTiles()).toHaveLength(0);
    expect(rows()).not.toContain("complimentary");
    expect(card("holder")).not.toContain("Complimentary re-adjustment until");
  });
});
