// @vitest-environment jsdom
import { byLabel, choose, click, settle, typeField, until } from "@/components/block-editor/__tests__/dom";
import { act, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HomeVisitBooking } from "@/lib/appointments/home-visit";

const h = vi.hoisted(() => ({ ga: vi.fn(), push: vi.fn(), leave: vi.fn(), stripe: vi.fn(async (): Promise<object | null> => null) }));
vi.mock("@/lib/appointments/leave-for-payment", () => ({ leaveForPayment: h.leave }));
vi.mock("@/lib/stripe/browser", () => ({ stripeJs: h.stripe }));
vi.mock("next/dynamic", async (original) => {
  const real = await original<typeof import("next/dynamic")>();
  return {
    default: (loader: () => Promise<ComponentType>, options?: object) => {
      if (!/home-visit-pay-step/.test(String(loader))) return real.default(loader, options);
      return function PayStepStub(props: {
        orderId: string;
        clientSecret: string;
        deadlineMs: number;
        when: string;
        address: string;
        feeLabel: string;
        onExit: (why: "back" | "expired" | "failed") => void;
      }) {
        return (
          <div data-testid="pay-step" data-order={props.orderId} data-secret={props.clientSecret} data-deadline={props.deadlineMs}>
            {props.when} | {props.address} | {props.feeLabel}
            {(["back", "expired", "failed"] as const).map((why) => (
              <button key={why} type="button" data-exit={why} onClick={() => props.onExit(why)}>
                {why}
              </button>
            ))}
          </div>
        );
      };
    },
  };
});
vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg/appointments",
  useRouter: () => ({ push: h.push, replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/analytics/ga-events", async (original) => ({
  ...(await original<typeof import("@/lib/analytics/ga-events")>()),
  trackGaEvent: h.ga,
}));

const { BookingFlow } = await import("@/components/slide-in-pages/booking-flow");
const { BookAppointmentOverlay } = await import("@/components/slide-in-pages/book-appointment-overlay");
const { openBookAppointment } = await import("@/lib/book-appointment");

const HOME: HomeVisitBooking = {
  homeVisitMinutes: 90,
  homeVisitExtraPersonMinutes: 30,
  homeVisitExcludedSectors: ["62"],
  leadDays: 2,
  feeLabel: null,
};
const LOCATIONS = [{ id: "loc-1", name: "Studio One", type: "own", address: "1 Example Road" }];
const STREET = "Blk 123 Example Street 4";
const SLOT = { id: "s1", startIso: "2027-01-08T02:00:00.000Z", endIso: "2027-01-08T03:30:00.000Z" };
const RANGE = new Intl.DateTimeFormat("en-SG", {
  timeZone: "Asia/Singapore",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
}).formatRange(new Date(SLOT.startIso), new Date(SLOT.endIso));
const STUDIO_NOTE = "Get it customised and bring home immediately.";

let host: HTMLDivElement;
let root: Root;
let bookReply: { status: number; body: unknown };
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  if (init?.method === "POST") {
    return { ok: bookReply.status < 400, status: bookReply.status, json: async () => bookReply.body };
  }
  if (url.includes("month=")) return { ok: true, json: async () => ({ ok: true, days: [{ date: "2027-01-08", count: 3 }] }) };
  return { ok: true, json: async () => ({ ok: true, slots: [SLOT], suggestions: [] }) };
});

const field = (id: string) => document.getElementById(id) as HTMLInputElement;
const radio = (name: string, value: string) =>
  document.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`)!;
const submitButton = () => document.querySelector<HTMLButtonElement>('button[type="submit"]')!;
const slotButton = () => byLabel(RANGE);
const urls = () => fetchMock.mock.calls.map(([url]) => String(url));
const posted = () => JSON.parse(String(fetchMock.mock.calls.find(([, init]) => init?.method === "POST")![1]!.body));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-05T04:00:00Z"));
  bookReply = { status: 200, body: { ok: true, eventId: "evt-1" } };
  fetchMock.mockClear();
  h.ga.mockClear();
  h.push.mockClear();
  h.leave.mockClear();
  h.stripe.mockReset();
  h.stripe.mockResolvedValue(null);
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal("fetch", fetchMock);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function show(props: Partial<Parameters<typeof BookingFlow>[0]> = {}) {
  await act(async () =>
    root.render(
      <BookingFlow
        type="customisation"
        locations={LOCATIONS}
        homeVisits={HOME}
        initialVisit="home"
        studioNote={STUDIO_NOTE}
        homeNote="Measured on your own bed."
        {...props}
      />,
    ),
  );
}

async function pickDay(ymd = "2027-01-08") {
  await click(field("booking-date"));
  await until(() => document.querySelector('[role="grid"]'));
  await click(document.querySelector<HTMLElement>(`td[data-day="${ymd}"] button`)!);
  await settle(20);
}

async function pickSlot() {
  await pickDay();
  await click(await until(slotButton));
}

function fillContact() {
  typeField(field("booking-name"), "Ada Tan");
  typeField(field("booking-phone"), "91234567");
  typeField(field("booking-email"), "ada@example.com");
}

function fillAddress() {
  typeField(field("booking-postal"), "560123");
  typeField(field("booking-street"), STREET);
}

async function ready() {
  await show();
  fillAddress();
  fillContact();
  await pickSlot();
}

async function book() {
  await click(submitButton());
  await settle(20);
}

describe("where the fitting is", () => {
  it("offers no choice while home visits are off, even when the link asks for one", async () => {
    await show({ homeVisits: null });
    expect(radio("booking-visit", "home")).toBeNull();
    expect(field("booking-postal")).toBeNull();
    expect(field("booking-location")).not.toBeNull();
    expect(submitButton().textContent).toBe("Confirm booking");
    expect(host.textContent).toContain(STUDIO_NOTE);
    expect(host.textContent).toContain("How many people are coming?");
  });

  it("opens on home when asked, and swaps the address for the Location on a switch", async () => {
    await show();
    expect(radio("booking-visit", "home").checked).toBe(true);
    expect(field("booking-location")).toBeNull();
    expect(host.textContent).toContain("We come to you. Allow about 90 minutes.");
    expect(host.textContent).not.toContain(STUDIO_NOTE);
    expect(submitButton().textContent).toBe("Book home visit");

    await click(radio("booking-visit", "studio"));
    expect(field("booking-postal")).toBeNull();
    expect(field("booking-location")).not.toBeNull();
    expect(host.textContent).toContain(STUDIO_NOTE);
    expect(submitButton().textContent).toBe("Confirm booking");
  });

  it("starts on the studio when the link does not ask for a home visit", async () => {
    await show({ initialVisit: "studio" });
    expect(radio("booking-visit", "studio").checked).toBe(true);
    expect(field("booking-location")).not.toBeNull();
  });
});

describe("the address", () => {
  it("checks the postal code at six digits, and says which way it fails", async () => {
    await show();
    const status = () => document.getElementById("booking-postal-status")!.textContent;
    typeField(field("booking-postal"), "56012");
    expect(status()).toBe("");
    typeField(field("booking-postal"), "560 123");
    expect(field("booking-postal").value).toBe("560123");
    expect(status()).toBe("We visit this address.");
    typeField(field("booking-postal"), "990123");
    expect(status()).toBe("Enter a 6-digit Singapore postal code.");
    expect(byLabel("Book a studio visit")).toBeNull();
    typeField(field("booking-postal"), "620123");
    expect(status()).toContain("We don't visit this area yet.");
    expect(host.querySelector('a[href^="https://wa.me/"]')).not.toBeNull();
    await click(byLabel("Book a studio visit")!);
    expect(radio("booking-visit", "studio").checked).toBe(true);
  });

  it("says a short postal code is wrong once the field is left", async () => {
    await show();
    typeField(field("booking-postal"), "5601");
    act(() => {
      field("booking-postal").focus();
      field("booking-postal").blur();
    });
    expect(document.getElementById("booking-postal-status")!.textContent).toBe("Enter a 6-digit Singapore postal code.");
  });

  it("holds the button until the postal code is one we visit and the street is filled", async () => {
    await ready();
    expect(submitButton().disabled).toBe(false);
    for (const postal of ["", "5601", "990123", "620123"]) {
      typeField(field("booking-postal"), postal);
      expect(submitButton().disabled, postal).toBe(true);
    }
    typeField(field("booking-postal"), "560123");
    typeField(field("booking-street"), "   ");
    expect(submitButton().disabled).toBe(true);
    typeField(field("booking-street"), STREET);
    expect(submitButton().disabled).toBe(false);
  });
});

describe("the times", () => {
  it("asks for home visit times for the party, from the first day staff can come", async () => {
    await show();
    await click(radio("booking-party", "3"));
    expect(host.textContent).toContain("For 3 people, the visit takes about 150 minutes.");
    expect(host.textContent).toContain("Home visits can be booked from 2 days ahead.");
    await pickDay();
    expect(urls()).toContain("/api/appointments/slots?month=2027-01&party=3&visit=home");
    expect(urls()).toContain("/api/appointments/slots?date=2027-01-08&party=3&visit=home");
    expect(urls().every((url) => url.includes("visit=home"))).toBe(true);
  });

  it("keeps days inside the notice shut even when the open days cannot be read", async () => {
    fetchMock.mockImplementationOnce(async () => ({ ok: false, status: 502, json: async () => ({ error: "down" }) }) as never);
    await show();
    await click(field("booking-date"));
    await until(() => document.querySelector('[role="grid"]'));
    const shut = (ymd: string) => document.querySelector(`td[data-day="${ymd}"]`)!.getAttribute("data-disabled") === "true";
    expect(shut("2027-01-06")).toBe(true);
    expect(shut("2027-01-07")).toBe(false);
  });

  it("clears the chosen time and asks again when the party changes", async () => {
    await ready();
    fetchMock.mockClear();
    await click(radio("booking-party", "2"));
    await settle(20);
    expect(submitButton().disabled).toBe(true);
    expect(urls()).toContain("/api/appointments/slots?date=2027-01-08&party=2&visit=home");
  });

  it("clears the chosen time and asks again on a switch between home and studio", async () => {
    await ready();
    fetchMock.mockClear();
    await click(radio("booking-visit", "studio"));
    await settle(20);
    expect(urls()).toContain("/api/appointments/slots?date=2027-01-08&party=1");
    await click(radio("booking-visit", "home"));
    await settle(20);
    expect(urls()).toContain("/api/appointments/slots?date=2027-01-08&party=1&visit=home");
    expect(field("booking-street").value).toBe(STREET);
    expect(submitButton().disabled).toBe(true);
    await click(slotButton()!);
    expect(submitButton().disabled).toBe(false);
  });
});

describe("the summary", () => {
  it("names the time, length, address and what the customer needs to know", async () => {
    await ready();
    const summary = document.querySelector('[aria-labelledby="booking-summary-title"]')!.textContent!;
    expect(summary).toContain(`Fri, 8 Jan 2027, ${RANGE}About 90 minutes`);
    expect(summary).toContain(`${STREET}, Singapore 560123`);
    expect(summary).toContain("No call-out fee.");
    expect(summary).not.toContain("$0");
    expect(summary).toContain("Measured on your own bed.");
    expect(summary).toContain("An adult aged 18 or over needs to be home.");
  });

  it("quotes a fee above zero as paid now, and the button goes to payment", async () => {
    await show({ homeVisits: { ...HOME, feeLabel: "$40" } });
    expect(host.textContent).toContain("Home visit fee $40, paid now to confirm your booking.");
    expect(host.textContent).toContain("We hold your time for 15 minutes while you pay.");
    expect(host.textContent).toContain("There are no refunds on the home visit fee if you cancel.");
    expect(host.textContent).not.toContain("No call-out fee.");
    expect(submitButton().textContent).toBe("Continue to payment");
  });

  it("keeps the plain booking button and says nothing about paying when there is no fee", async () => {
    await show();
    expect(submitButton().textContent).toBe("Book home visit");
    expect(host.textContent).not.toContain("while you pay");
  });
});

describe("booking", () => {
  it("posts the address in the body with no Location, and leaves it out of everything else", async () => {
    const logs = (["log", "info", "warn", "error"] as const).map((level) => vi.spyOn(console, level));
    await show({ bookingsHref: "/en-sg/account/bookings" });
    fillAddress();
    typeField(field("booking-unit"), "#05-67");
    typeField(field("booking-access"), "Two cats");
    fillContact();
    await pickSlot();
    await book();

    const body = posted();
    expect(body).toMatchObject({
      visit: "home",
      home_address: { postalCode: "560123", street: STREET, unit: "#05-67", accessNotes: "Two cats" },
      start_iso: SLOT.startIso,
      party_size: 1,
    });
    expect(body).not.toHaveProperty("location_id");

    expect(h.ga.mock.calls).toEqual([
      [
        {
          name: "book_appointment",
          params: { location_id: "home", location_name: "Home visit", appointment_type: "customisation" },
        },
      ],
    ]);

    const text = host.textContent!;
    expect(text).toContain("We'll come to you");
    expect(text).toContain(`Fri, 8 Jan 2027, ${RANGE}`);
    expect(text).toContain(`${STREET}, #05-67, Singapore 560123`);
    expect(text).toContain("1 person");
    expect(text).toContain("You'll get a calendar invite by email now.");
    expect(text).toContain("We'll send a WhatsApp reminder the day before.");
    expect(text).toContain("Have the bed made as usual and your current pillow to hand.");

    const links = [...host.querySelectorAll("a")].map((a) => decodeURIComponent(a.href));
    expect(links.some((href) => href.includes("/api/appointments/ics?") && href.includes("visit=home"))).toBe(true);
    expect(links.some((href) => href.endsWith("/en-sg/account/bookings"))).toBe(true);
    const seen = [
      ...links,
      ...urls(),
      location.href,
      JSON.stringify({ ...localStorage }),
      JSON.stringify({ ...sessionStorage }),
      JSON.stringify(h.ga.mock.calls),
      JSON.stringify(logs.map((log) => log.mock.calls.map(String))),
    ].join("\n");
    for (const secret of ["560123", "Example Street", "05-67", "Two cats"]) expect(seen).not.toContain(secret);
    logs.forEach((log) => log.mockRestore());
  });

  it("goes to the payment page for a visit with a fee, and counts no booking until it is paid", async () => {
    await show({ homeVisits: { ...HOME, feeLabel: "$40" } });
    fillAddress();
    fillContact();
    await pickSlot();
    bookReply = { status: 200, body: { ok: true, checkoutUrl: "https://pay.test/c/1" } };
    await book();

    expect(posted()).toMatchObject({ visit: "home", locale: "en-US", payment_ui: "hosted" });
    expect(h.leave).toHaveBeenCalledWith("https://pay.test/c/1");
    expect(h.ga).not.toHaveBeenCalled();
    expect(host.textContent).not.toContain("We'll come to you");
    expect(submitButton().disabled).toBe(true);
  });

  const payStep = () => document.querySelector<HTMLElement>('[data-testid="pay-step"]');
  const exitPayStep = (why: string) => click(document.querySelector<HTMLButtonElement>(`[data-exit="${why}"]`)!);
  async function reachPayStep() {
    h.stripe.mockResolvedValue({});
    await show({ homeVisits: { ...HOME, feeLabel: "$240" } });
    fillAddress();
    fillContact();
    await pickSlot();
    bookReply = { status: 200, body: { ok: true, pay: { clientSecret: "cs_secret_1", orderId: "order-1", paySeconds: 900 } } };
    await book();
  }

  it("pays on our own page, with 15 minutes on the clock, when the payment form can load", async () => {
    await reachPayStep();
    expect(posted()).toMatchObject({ visit: "home", payment_ui: "elements" });
    const step = payStep()!;
    expect(step.dataset).toMatchObject({ order: "order-1", secret: "cs_secret_1" });
    expect(Number(step.dataset.deadline) - Date.now()).toBe(900_000);
    expect(step.textContent).toContain(`${RANGE} | ${STREET}`);
    expect(step.textContent).toContain("$240");
    expect(h.leave).not.toHaveBeenCalled();
    expect(h.ga).not.toHaveBeenCalled();
    expect(field("booking-postal")).toBeNull();
  });

  it("comes back to the form with everything still filled in when the customer changes details", async () => {
    await reachPayStep();
    await exitPayStep("back");
    expect(payStep()).toBeNull();
    expect(field("booking-postal").value).toBe("560123");
    expect(submitButton().disabled).toBe(false);
  });

  it("asks for a new time when the 15 minutes ran out", async () => {
    await reachPayStep();
    const before = urls().length;
    await exitPayStep("expired");
    await settle(20);
    expect(host.textContent).toContain("We've released the time you were holding. Pick a time to book again.");
    expect(submitButton().disabled).toBe(true);
    expect(urls().length).toBeGreaterThan(before);
  });

  it("uses Stripe's own page on the next try when the payment form could not load", async () => {
    await reachPayStep();
    await exitPayStep("failed");
    fetchMock.mockClear();
    bookReply = { status: 200, body: { ok: true, checkoutUrl: "https://pay.test/c/2" } };
    await book();
    expect(posted()).toMatchObject({ payment_ui: "hosted" });
    expect(h.leave).toHaveBeenCalledWith("https://pay.test/c/2");
  });

  it("says so when the fee could not be checked", async () => {
    await ready();
    bookReply = { status: 503, body: { error: "x", code: "fee_unread" } };
    await book();
    expect(host.textContent).toContain("We couldn't check the home visit fee just now.");
    expect(submitButton().disabled).toBe(false);
  });

  it("offers no link to Bookings to someone signed out", async () => {
    await ready();
    await book();
    expect(host.textContent).toContain("We'll come to you");
    expect(host.textContent).not.toContain("See your bookings");
  });

  it.each([
    [409, { code: "home_visits_disabled", error: "x" }, "Home visits aren't taking bookings right now."],
    [400, { code: "postal_invalid", error: "x" }, "Enter a 6-digit Singapore postal code."],
    [409, { code: "postal_outside", error: "x" }, "We don't visit this area yet."],
    [409, { code: "something_new", error: "Please call us" }, "Please call us"],
  ])("%s %j shows its own message and keeps the time", async (status, body, message) => {
    await ready();
    bookReply = { status, body };
    await book();
    expect(host.textContent).toContain(message);
    expect(host.textContent).not.toContain("That time was just taken");
    expect(submitButton().disabled).toBe(false);
    expect(h.ga).not.toHaveBeenCalled();
  });

  it("says the time was taken only when it was, and asks for the times again", async () => {
    await ready();
    bookReply = { status: 409, body: { error: "Slot no longer available" } };
    fetchMock.mockClear();
    await book();
    expect(host.textContent).toContain("That time was just taken. Please pick another.");
    expect(submitButton().disabled).toBe(true);
    expect(urls()).toContain("/api/appointments/slots?date=2027-01-08&party=1&visit=home");
  });

  it("treats a time that stopped being bookable as taken: its own words, the time cleared, the times asked again", async () => {
    await ready();
    bookReply = { status: 400, body: { error: "That time is not a bookable slot", code: "slot_unavailable" } };
    fetchMock.mockClear();
    await book();
    expect(host.textContent).toContain("That time was just taken. Please pick another.");
    expect(host.textContent).not.toContain("not a bookable slot");
    expect(submitButton().disabled).toBe(true);
    expect(urls()).toContain("/api/appointments/slots?date=2027-01-08&party=1&visit=home");
  });

  it("tells a studio customer that the Location closed, not that the time was taken", async () => {
    await show({ homeVisits: null, initialVisit: "studio" });
    await choose(field("booking-location"), "Studio One");
    fillContact();
    await pickDay();
    await click(await until(() => byLabel("10:00 am")));
    bookReply = { status: 409, body: { error: "x", code: "location_closed" } };
    await book();
    expect(posted()).toMatchObject({ location_id: "loc-1" });
    expect(posted()).not.toHaveProperty("visit");
    expect(host.textContent).toContain("This location isn't taking bookings right now.");
    expect(host.textContent).not.toContain("That time was just taken");
  });
});

describe("the booking overlay", () => {
  const pills = () =>
    [...document.querySelectorAll('[role="dialog"] button')].map((b) => b.textContent?.trim()).filter((s) => s && s !== "Close");

  it("shows Home visit between the two others only when it is on", async () => {
    await act(async () => root.render(<BookAppointmentOverlay />));
    await act(async () => openBookAppointment());
    await until(() => pills().length || null);
    expect(pills()).toEqual(["Customisation", "Readjustment"]);

    await act(async () => root.render(<BookAppointmentOverlay homeVisits />));
    expect(pills()).toEqual(["Customisation", "Home visit", "Readjustment"]);
    await click(byLabel("Home visit")!);
    expect(h.push).toHaveBeenCalledWith("/en-sg/appointments?type=customisation&visit=home");
  });
});
