import { describe, expect, it } from "vitest";

import {
  DEFAULT_PAYMENT_REMINDER_SETTINGS as D,
  nextPaymentReminder,
  nextReminderDue,
  parsePaymentReminderSettings,
  paymentReminderView,
  reminderStamp,
  paymentReminderSettingsToStored,
  planPaymentReminder,
  type PaymentReminderSettings,
  type PaymentReminderState,
} from "../index";

const ASSIGNED = new Date("2026-09-01T00:00:00Z");
const day = (n: number) => new Date(ASSIGNED.getTime() + n * 24 * 60 * 60 * 1000);

const fresh: PaymentReminderState = {
  assignedAt: ASSIGNED,
  lastReminderAt: null,
  remindersSent: 0,
};

describe("parsePaymentReminderSettings", () => {
  it("falls back to defaults on empty storage", () => {
    expect(parsePaymentReminderSettings({})).toEqual(D);
  });

  it("round-trips through stored form", () => {
    const s: PaymentReminderSettings = {
      enabled: false,
      firstDelayDays: 5,
      intervalDays: 7,
      maxReminders: 2,
    };
    expect(parsePaymentReminderSettings(paymentReminderSettingsToStored(s))).toEqual(s);
  });

  it("accepts a zero first delay but never a zero interval", () => {
    const s = parsePaymentReminderSettings({
      results_payment_reminder_first_days: "0",
      results_payment_reminder_interval_days: "0",
    });
    expect(s.firstDelayDays).toBe(0);
    expect(s.intervalDays).toBe(1);
  });

  it("ignores garbage and negatives", () => {
    const s = parsePaymentReminderSettings({
      results_payment_reminder_first_days: "-3",
      results_payment_reminder_max: "not a number",
    });
    expect(s.firstDelayDays).toBe(D.firstDelayDays);
    expect(s.maxReminders).toBe(D.maxReminders);
  });

  it("treats max 0 as 'never chase' without touching the switch", () => {
    const s = parsePaymentReminderSettings({ results_payment_reminder_max: "0" });
    expect(s.enabled).toBe(true);
    expect(planPaymentReminder(fresh, s, day(365))).toBe("none");
  });
});

describe("planPaymentReminder", () => {
  it("waits the first delay, then fires", () => {
    expect(planPaymentReminder(fresh, D, day(2))).toBe("none");
    expect(planPaymentReminder(fresh, D, day(3))).toBe("remind");
  });

  it("measures later reminders from the last one, not from assignment", () => {
    const sent = { assignedAt: ASSIGNED, lastReminderAt: day(3), remindersSent: 1 };
    expect(planPaymentReminder(sent, D, day(5))).toBe("none");
    expect(planPaymentReminder(sent, D, day(6))).toBe("remind");
  });

  it("stops at the cap", () => {
    const done = {
      assignedAt: ASSIGNED,
      lastReminderAt: day(9),
      remindersSent: D.maxReminders,
    };
    expect(planPaymentReminder(done, D, day(400))).toBe("none");
    expect(nextReminderDue(done, D)).toBeNull();
  });

  it("sends nothing at all when disabled", () => {
    const off = { ...D, enabled: false };
    expect(planPaymentReminder(fresh, off, day(365))).toBe("none");
  });

  it("does not skip a reminder the daily cron arrives late for", () => {
    expect(planPaymentReminder(fresh, D, day(4))).toBe("remind");
  });

  describe("notAfter (the Authorization hold's death)", () => {
    const holdDies = day(7);

    it("sends the chases that land while the hold is alive", () => {
      const held = { ...fresh, notAfter: holdDies };
      expect(planPaymentReminder(held, D, day(3))).toBe("remind");
    });

    it("never promises payment on a hold that has already died", () => {
      const held = {
        assignedAt: ASSIGNED,
        lastReminderAt: day(3),
        remindersSent: 1,
        notAfter: holdDies,
      };
      expect(planPaymentReminder(held, D, day(8))).toBe("none");
    });

    it("schedules nothing whose due date is past the deadline", () => {
      const held = {
        assignedAt: ASSIGNED,
        lastReminderAt: day(6),
        remindersSent: 2,
        notAfter: holdDies,
      };
      expect(nextReminderDue(held, D)).toBeNull();
      expect(planPaymentReminder(held, D, day(9))).toBe("none");
    });

    it("leaves a no-hold Result unbounded", () => {
      expect(planPaymentReminder(fresh, D, day(30))).toBe("remind");
      const late = { ...fresh, lastReminderAt: day(20), remindersSent: 1 };
      expect(planPaymentReminder(late, D, day(23))).toBe("remind");
    });

    it("is the deadline, not the lateness, that stops a held Result", () => {
      const late = { ...fresh, lastReminderAt: day(20), remindersSent: 1 };
      expect(planPaymentReminder(late, D, day(23))).toBe("remind");
      expect(
        planPaymentReminder({ ...late, notAfter: day(7) }, D, day(23)),
      ).toBe("none");
    });
  });

  it("walks a full three-reminder schedule and then goes quiet", () => {
    let state = fresh;
    const fired: number[] = [];
    for (let d = 0; d <= 30; d++) {
      if (planPaymentReminder(state, D, day(d)) === "remind") {
        fired.push(d);
        state = {
          ...state,
          lastReminderAt: day(d),
          remindersSent: state.remindersSent + 1,
        };
      }
    }
    expect(fired).toEqual([3, 6, 9]);
  });
});

const HOUR = 60 * 60 * 1000;

type Sent = { at: number; plan: "remind" | "last_day" };

function walkHourly(
  start: PaymentReminderState,
  settings: PaymentReminderSettings,
  fromDay: number,
  toDay: number,
): { sent: Sent[]; state: PaymentReminderState } {
  let state = start;
  const sent: Sent[] = [];
  for (let t = day(fromDay).getTime(); t <= day(toDay).getTime(); t += HOUR) {
    const now = new Date(t);
    const plan = planPaymentReminder(state, settings, now);
    if (plan === "none") continue;
    sent.push({ at: (t - ASSIGNED.getTime()) / (24 * HOUR), plan });
    const stamp = reminderStamp(plan, state.remindersSent, now);
    state =
      "last_day_reminder_at" in stamp
        ? { ...state, lastDayReminderAt: now }
        : { ...state, lastReminderAt: now, remindersSent: stamp.payment_reminder_count };
  }
  return { sent, state };
}

describe("the last-day reminder", () => {
  it("assigned on day 5 of a 7-day hold: exactly one reminder, on the last day", () => {
    const holdStart = day(-5);
    const held: PaymentReminderState = { ...fresh, notAfter: new Date(holdStart.getTime() + 7 * 24 * HOUR) };
    const { sent, state } = walkHourly(held, D, 0, 10);
    expect(sent).toEqual([{ at: 1, plan: "last_day" }]);
    expect(state.remindersSent).toBe(0);
  });

  it("assigned on day 0: the usual ones, then the last-day one, never two within 24 hours", () => {
    const held = { ...fresh, notAfter: day(7) };
    const { sent } = walkHourly(held, D, 0, 10);
    expect(sent).toEqual([
      { at: 3, plan: "remind" },
      { at: 6, plan: "last_day" },
    ]);
  });

  it("is skipped when a usual reminder went out in the 24 hours before it", () => {
    const every2 = { ...D, intervalDays: 2 };
    const { sent } = walkHourly({ ...fresh, notAfter: day(7) }, every2, 0, 10);
    expect(sent).toEqual([
      { at: 3, plan: "remind" },
      { at: 5, plan: "remind" },
    ]);
    for (let i = 1; i < sent.length; i++) expect(sent[i].at - sent[i - 1].at).toBeGreaterThanOrEqual(1);
  });

  it("is still sent when a usual reminder went out just over 24 hours before it", () => {
    const state = { ...fresh, notAfter: day(7), lastReminderAt: new Date(day(5).getTime() - HOUR), remindersSent: 1 };
    expect(planPaymentReminder(state, D, day(6))).toBe("last_day");
    const tooClose = { ...state, lastReminderAt: new Date(day(5).getTime() + HOUR) };
    expect(planPaymentReminder(tooClose, D, day(6))).toBe("none");
  });

  it("is not counted against maxReminders, and goes out after the count is used up", () => {
    const once = { ...D, maxReminders: 1 };
    const { sent, state } = walkHourly({ ...fresh, notAfter: day(7) }, once, 0, 10);
    expect(sent).toEqual([
      { at: 3, plan: "remind" },
      { at: 6, plan: "last_day" },
    ]);
    expect(state.remindersSent).toBe(1);
    expect(reminderStamp("last_day", 1, day(6))).toEqual({ last_day_reminder_at: day(6).toISOString() });
  });

  it("is sent once: its stamp, not the count, stops a second one", () => {
    const stamped = { ...fresh, notAfter: day(7), lastReminderAt: day(3), remindersSent: 1, lastDayReminderAt: day(6) };
    for (let h = 0; h < 24; h++) {
      expect(planPaymentReminder(stamped, D, new Date(day(6).getTime() + h * HOUR))).toBe("none");
    }
    expect(nextPaymentReminder(stamped, D)).toBeNull();
  });

  it("is not sent a second time when the end moves later (a re-authorised hold)", () => {
    const moved = { ...fresh, notAfter: day(14), lastReminderAt: day(3), remindersSent: 3, lastDayReminderAt: day(6) };
    expect(planPaymentReminder(moved, D, day(13))).toBe("none");
  });

  it("sends nothing at or after the end, even if nothing was ever sent", () => {
    const held = { ...fresh, notAfter: day(7) };
    expect(planPaymentReminder(held, D, day(7))).toBe("none");
    expect(planPaymentReminder(held, D, day(30))).toBe("none");
  });

  it("sends nothing at all when disabled", () => {
    const off = { ...D, enabled: false };
    expect(walkHourly({ ...fresh, notAfter: day(7) }, off, 0, 10).sent).toEqual([]);
    expect(nextPaymentReminder({ ...fresh, notAfter: day(7) }, off)).toBeNull();
  });

  it("no hold (an Assisted customisation): no last-day reminder, the usual three still go", () => {
    const { sent } = walkHourly(fresh, D, 0, 30);
    expect(sent).toEqual([
      { at: 3, plan: "remind" },
      { at: 6, plan: "remind" },
      { at: 9, plan: "remind" },
    ]);
  });
});

describe("paymentReminderView (the Results row)", () => {
  it("names the next reminder and whether it is the last-day one", () => {
    const held = { ...fresh, notAfter: day(7), lastReminderAt: day(3), remindersSent: 1 };
    expect(paymentReminderView("payment_reminder", held, D)).toEqual({
      via: "payment_reminder",
      canRemind: true,
      sent: 1,
      max: 3,
      lastSentAt: day(3).toISOString(),
      lastDaySentAt: null,
      nextDueAt: day(6).toISOString(),
      nextIsLastDay: true,
    });
  });

  it("reports the last-day send as the latest one, and nothing next", () => {
    const held = { ...fresh, notAfter: day(7), lastReminderAt: day(3), remindersSent: 1, lastDayReminderAt: day(6) };
    const view = paymentReminderView("payment_link_reminder", held, D);
    expect(view.lastSentAt).toBe(day(6).toISOString());
    expect(view.lastDaySentAt).toBe(day(6).toISOString());
    expect(view.nextDueAt).toBeNull();
  });

  it("says a row with no email cannot be reminded", () => {
    expect(paymentReminderView("payment_reminder", null, D)).toMatchObject({ canRemind: false, nextDueAt: null });
  });
});

describe("with the real daily run (02:00 UTC)", () => {
  const runsBetween = (from: Date, to: Date): Date[] => {
    const first = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate(), 2));
    const out: Date[] = [];
    for (let t = first.getTime(); t <= to.getTime(); t += 24 * HOUR) if (t >= from.getTime()) out.push(new Date(t));
    return out;
  };

  const daily = (start: PaymentReminderState, settings: PaymentReminderSettings) => {
    let state = start;
    const sent: Array<{ at: Date; plan: "remind" | "last_day" }> = [];
    for (const now of runsBetween(start.assignedAt, new Date(start.notAfter!.getTime() + 2 * 24 * HOUR))) {
      const plan = planPaymentReminder(state, settings, now);
      if (plan === "none") continue;
      sent.push({ at: now, plan });
      const stamp = reminderStamp(plan, state.remindersSent, now);
      state =
        "last_day_reminder_at" in stamp
          ? { ...state, lastDayReminderAt: now }
          : { ...state, lastReminderAt: now, remindersSent: stamp.payment_reminder_count };
    }
    return sent;
  };

  it("sends the last-day one on the first run after the end is less than 24 hours away, though the run before was earlier", () => {
    const end = new Date("2026-12-20T10:00:00Z");
    const state = { ...fresh, assignedAt: new Date("2026-12-13T10:00:00Z"), notAfter: end };
    expect(planPaymentReminder(state, { ...D, maxReminders: 0 }, new Date("2026-12-19T02:00:00Z"))).toBe("none");
    expect(planPaymentReminder(state, { ...D, maxReminders: 0 }, new Date("2026-12-20T02:00:00Z"))).toBe("last_day");
  });

  const lengths = [49, 60, 72, 96, 120, 168].map((hours) => hours * HOUR);

  it("every hold or link longer than 48 hours, made at any hour, gets one last-day reminder in its last 24 hours, unless a usual one went in the 24 hours before that", () => {
    const skipped: string[] = [];
    for (const length of lengths) {
      for (let hour = 0; hour < 24; hour++) {
        const made = new Date(Date.UTC(2026, 11, 1, hour, 17));
        const end = new Date(made.getTime() + length);
        const lastDayAt = end.getTime() - 24 * HOUR;
        const sent = daily({ ...fresh, assignedAt: made, notAfter: end }, D);
        const lastDays = sent.filter((s) => s.plan === "last_day");
        const label = `${length / HOUR}h made at ${hour}:17`;
        if (lastDays.length === 0) {
          skipped.push(label);
          expect(sent.some((s) => s.plan === "remind" && s.at.getTime() >= lastDayAt - 24 * HOUR), label).toBe(true);
          continue;
        }
        expect(lastDays, label).toHaveLength(1);
        expect(lastDays[0].at.getTime(), label).toBeGreaterThanOrEqual(lastDayAt);
        expect(lastDays[0].at.getTime(), label).toBeLessThan(end.getTime());
      }
    }
    expect(skipped.every((l) => l.startsWith("120h"))).toBe(true);
    expect(skipped).toHaveLength(24);
  });

  it("assigned late in a hold, the customer is still reminded in the last 48 hours, never twice in 24 hours, never after the end", () => {
    for (const length of lengths) {
      for (let hour = 0; hour < 24; hour++) {
        const held = new Date(Date.UTC(2026, 11, 1, hour, 17));
        const end = new Date(held.getTime() + length);
        for (let late = 0; late < length - 24 * HOUR; late += 6 * HOUR) {
          const sent = daily({ ...fresh, assignedAt: new Date(held.getTime() + late), notAfter: end }, D);
          const label = `${length / HOUR}h, held ${hour}:17, assigned +${late / HOUR}h`;
          expect(sent.some((s) => end.getTime() - s.at.getTime() <= 48 * HOUR), label).toBe(true);
          expect(sent.filter((s) => s.plan === "last_day").length, label).toBeLessThanOrEqual(1);
          for (const s of sent) expect(s.at.getTime(), label).toBeLessThan(end.getTime());
          for (let i = 1; i < sent.length; i++) {
            expect(sent[i].at.getTime() - sent[i - 1].at.getTime(), label).toBeGreaterThanOrEqual(24 * HOUR);
          }
        }
      }
    }
  });
});
