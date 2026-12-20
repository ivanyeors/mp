import { describe, expect, it } from "vitest";

import type { OwnPillowView } from "@/lib/customer-pillow/view";
import type { SleepFeel, SleepNight } from "@/lib/sleep/nights";

import {
  firmnessNudge,
  nudgeLine,
  savedLine,
  sleepChoices,
  sleepReadjustment,
  sleepWeek,
  type SleepHome,
} from "../sleep";
import type { HomePerson, HomePillows, HomeVisits } from "../tiles";
import { cardUnits } from "./pillow-year-sample";

const TODAY = "2026-12-19";

const night = (n: string, feel: SleepFeel | null = "just_right", bedtime = "23:00", wokeAt = "07:00"): SleepNight => ({ night: n, bedtime, wokeAt, feel });

const home = (nights: SleepNight[], over: Partial<SleepHome> = {}): SleepHome => ({ today: TODAY, nights, perNight: 1, paidNights: [], ...over });

describe("the 7-night chart", () => {
  it("covers the 7 nights up to last night, oldest first, with hours across midnight", () => {
    const week = sleepWeek([night("2026-12-18", "too_high", "23:30", "07:00"), night("2026-12-15", null, "01:00", "08:00")], TODAY);
    expect(week.map((b) => b.night)).toEqual(["2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]);
    expect(week.at(-1)).toEqual({ night: "2026-12-18", minutes: 450, feel: "too_high" });
    expect(week[3]).toEqual({ night: "2026-12-15", minutes: 420, feel: null });
    expect(week[0]).toEqual({ night: "2026-12-12", minutes: null, feel: null });
  });
});

describe("the night choice", () => {
  it("offers only last night and the night before, each with what was saved and whether it still pays", () => {
    const choices = sleepChoices(home([night("2026-12-17", "too_low"), night("2026-12-10")], { paidNights: ["2026-12-17"] }));
    expect(choices).toEqual([
      { night: "2026-12-18", saved: null, pays: true },
      { night: "2026-12-17", saved: night("2026-12-17", "too_low"), pays: false },
    ]);
  });

  it("promises no points when the night amount is 0", () => {
    expect(sleepChoices(home([], { perNight: 0 })).map((c) => c.pays)).toEqual([false, false]);
  });
});

describe("the firmness nudge", () => {
  const week = (feels: (SleepFeel | null)[]) =>
    sleepWeek(
      feels.map((f, i) => night(`2026-12-${String(18 - i).padStart(2, "0")}`, f)),
      TODAY,
    );

  it("shows at 3 nights of 7 too high, not at 2", () => {
    expect(firmnessNudge(week(["too_high", "too_high", "just_right", null, "just_right"]))).toEqual([]);
    const three = firmnessNudge(week(["too_high", "just_right", "too_high", null, "too_high"]));
    expect(three).toEqual([{ feel: "too_high", nights: 3 }]);
    expect(nudgeLine(three)).toBe("Your pillow felt too high on 3 nights this week.");
  });

  it("shows at 3 nights too low, and names both when both reach 3", () => {
    expect(nudgeLine(firmnessNudge(week(["too_low", "too_low", "too_low"])))).toBe("Your pillow felt too low on 3 nights this week.");
    expect(nudgeLine(firmnessNudge(week(["too_low", "too_high", "too_low", "too_high", "too_low", "too_high"])))).toBe(
      "Your pillow felt too high on 3 nights and too low on 3 nights this week.",
    );
  });

  it("counts only the 7 nights in the chart", () => {
    const old = [night("2026-12-11", "too_high"), night("2026-12-10", "too_high"), night("2026-12-09", "too_high")];
    expect(firmnessNudge(sleepWeek([night("2026-12-18", "too_high"), ...old], TODAY))).toEqual([]);
  });
});

const view = { size: "M" } as OwnPillowView;
const person = (key: string, name: string | null, product = "Premium Mpillow"): HomePerson => ({
  key,
  name,
  pillow: { view, product, tier: "premium", arrivedOn: "2026-11-20", orderNumber: "MP-10482", orderItemId: `i-${key}` },
  bolsters: [],
});
const pillows = (people: HomePerson[]): HomePillows => ({ people, units: cardUnits(people), unnamed: null, names: [], namesOrderNumber: null });
const visits = (readjustments: HomeVisits["readjustments"]): HomeVisits => ({ next: null, upcoming: [], readjustments, visitPoints: 50 });

describe("the re-adjustment the nudge links", () => {
  it("is the one booked for the Customer's own pillow", () => {
    const booked = visits([
      { on: "2026-12-30T06:30:00Z", detail: "Basic Mpillow · Size M", orderItemId: "i-s-mum" },
      { on: "2027-01-05T06:30:00Z", detail: "Premium Mpillow · Size M", orderItemId: "i-holder" },
    ]);
    expect(sleepReadjustment(booked, pillows([person("holder", null), person("s-mum", "Mum", "Basic Mpillow")]))).toBe("2027-01-05T06:30:00Z");
  });

  it("is none when only someone else's pillow is booked, so the nudge offers to book", () => {
    const booked = visits([{ on: "2026-12-30T06:30:00Z", detail: "Basic Mpillow · Size M", orderItemId: "i-s-mum" }]);
    expect(sleepReadjustment(booked, pillows([person("holder", null), person("s-mum", "Mum", "Basic Mpillow")]))).toBeNull();
  });

  it("is the first one booked when the Customer has no pillow of their own on record", () => {
    const booked = visits([
      { on: "2027-01-05T06:30:00Z", detail: null, orderItemId: null },
      { on: "2026-12-30T06:30:00Z", detail: null, orderItemId: null },
    ]);
    expect(sleepReadjustment(booked, null)).toBe("2026-12-30T06:30:00Z");
    expect(sleepReadjustment(visits([]), null)).toBeNull();
  });

  it("is none when the Customer has no pillow of their own but someone else on the account does, so the nudge offers to book", () => {
    const booked = visits([{ on: "2026-12-30T06:30:00Z", detail: "Basic Mpillow · Size M", orderItemId: "i-s-mum" }]);
    const noOwn: HomePerson = { key: "holder", name: null, pillow: null, bolsters: [] };
    expect(sleepReadjustment(booked, pillows([noOwn, person("s-mum", "Mum", "Basic Mpillow")]))).toBeNull();
    expect(sleepReadjustment(booked, pillows([person("s-mum", "Mum", "Basic Mpillow")]))).toBeNull();
    const unmatched = visits([{ on: "2026-12-30T06:30:00Z", detail: null, orderItemId: null }]);
    expect(sleepReadjustment(unmatched, pillows([noOwn, person("s-mum", "Mum", "Basic Mpillow")]))).toBeNull();
  });

  it("falls back to the first one booked when nobody else on the account has a pillow either", () => {
    const booked = visits([
      { on: "2027-01-05T06:30:00Z", detail: null, orderItemId: null },
      { on: "2026-12-30T06:30:00Z", detail: null, orderItemId: null },
    ]);
    const noOwn: HomePerson = { key: "holder", name: null, pillow: null, bolsters: [] };
    const dadBolsterOnly: HomePerson = { key: "s-dad", name: "Dad", pillow: null, bolsters: [{ key: "b1", arrivedOn: "2026-11-20", orderNumber: "MP-10482" }] };
    expect(sleepReadjustment(booked, pillows([noOwn, dadBolsterOnly]))).toBe("2026-12-30T06:30:00Z");
    expect(sleepReadjustment(booked, pillows([]))).toBe("2026-12-30T06:30:00Z");
  });

  it("is unknown when the visits could not be read", () => {
    expect(sleepReadjustment(null, pillows([person("holder", null)]))).toBeUndefined();
  });
});

describe("after saving", () => {
  it("shows the points earned, or Saved when the night earned nothing", () => {
    expect(savedLine(1)).toBe("+1 point earned");
    expect(savedLine(2)).toBe("+2 points earned");
    expect(savedLine(0)).toBe("Saved");
  });
});
