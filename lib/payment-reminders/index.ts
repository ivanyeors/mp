export type PaymentReminderSettings = {
  enabled: boolean;
  firstDelayDays: number;
  intervalDays: number;
  maxReminders: number;
};

export const DEFAULT_PAYMENT_REMINDER_SETTINGS: PaymentReminderSettings = {
  enabled: true,
  firstDelayDays: 3,
  intervalDays: 3,
  maxReminders: 3,
};

export const PAYMENT_REMINDER_SETTING_KEYS = [
  "results_payment_reminder_enabled",
  "results_payment_reminder_first_days",
  "results_payment_reminder_interval_days",
  "results_payment_reminder_max",
] as const;

function parseBool(v: string | undefined, fallback: boolean): boolean {
  if (v == null || v === "") return fallback;
  return v === "1" || v.toLowerCase() === "true" || v === "yes";
}

function parseDays(v: string | undefined, fallback: number): number {
  if (v == null || v === "") return fallback;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.floor(n);
}

function parseCount(v: string | undefined, fallback: number): number {
  if (v == null || v === "") return fallback;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.floor(n);
}

export function parsePaymentReminderSettings(
  stored: Record<string, string>,
): PaymentReminderSettings {
  const d = DEFAULT_PAYMENT_REMINDER_SETTINGS;
  return {
    enabled: parseBool(stored.results_payment_reminder_enabled, d.enabled),
    firstDelayDays: parseDays(
      stored.results_payment_reminder_first_days,
      d.firstDelayDays,
    ),
    intervalDays: Math.max(
      1,
      parseDays(stored.results_payment_reminder_interval_days, d.intervalDays),
    ),
    maxReminders: parseCount(stored.results_payment_reminder_max, d.maxReminders),
  };
}

export function paymentReminderSettingsToStored(
  s: PaymentReminderSettings,
): Record<string, string> {
  return {
    results_payment_reminder_enabled: s.enabled ? "true" : "false",
    results_payment_reminder_first_days: String(s.firstDelayDays),
    results_payment_reminder_interval_days: String(s.intervalDays),
    results_payment_reminder_max: String(s.maxReminders),
  };
}

export type PaymentReminderState = {
  assignedAt: Date;
  lastReminderAt: Date | null;
  remindersSent: number;
  notAfter?: Date | null;
  lastDayReminderAt?: Date | null;
};

export type PaymentReminderPlan = "remind" | "last_day" | "none";

export type NextPaymentReminder = { at: Date; lastDay: boolean };

const DAY_MS = 24 * 60 * 60 * 1000;

export const LAST_DAY_REMINDER_HOURS = 24;

const LAST_DAY_MS = LAST_DAY_REMINDER_HOURS * 60 * 60 * 1000;

function lastDayDueAt(state: PaymentReminderState): Date | null {
  return state.notAfter ? new Date(state.notAfter.getTime() - LAST_DAY_MS) : null;
}

function latestSent(state: PaymentReminderState): Date | null {
  const times = [state.lastReminderAt, state.lastDayReminderAt].filter((d): d is Date => d != null);
  return times.length ? new Date(Math.max(...times.map((d) => d.getTime()))) : null;
}

function lastDayStillOwed(state: PaymentReminderState, lastDay: Date): boolean {
  if (state.lastDayReminderAt) return false;
  const sent = latestSent(state);
  return !sent || sent.getTime() < lastDay.getTime() - LAST_DAY_MS;
}

export function nextReminderDue(
  state: PaymentReminderState,
  settings: PaymentReminderSettings,
): Date | null {
  if (!settings.enabled) return null;
  if (state.remindersSent >= settings.maxReminders) return null;
  const anchor = state.lastReminderAt ?? state.assignedAt;
  const days = state.lastReminderAt ? settings.intervalDays : settings.firstDelayDays;
  const due = new Date(anchor.getTime() + days * DAY_MS);
  const lastDay = lastDayDueAt(state);
  if (lastDay && due.getTime() >= lastDay.getTime()) return null;
  return due;
}

export function nextPaymentReminder(
  state: PaymentReminderState,
  settings: PaymentReminderSettings,
): NextPaymentReminder | null {
  if (!settings.enabled) return null;
  const usual = nextReminderDue(state, settings);
  if (usual) return { at: usual, lastDay: false };
  const lastDay = lastDayDueAt(state);
  if (lastDay && lastDayStillOwed(state, lastDay)) return { at: lastDay, lastDay: true };
  return null;
}

export function planPaymentReminder(
  state: PaymentReminderState,
  settings: PaymentReminderSettings,
  now: Date,
): PaymentReminderPlan {
  if (!settings.enabled) return "none";
  if (state.notAfter && now.getTime() >= state.notAfter.getTime()) return "none";
  const lastDay = lastDayDueAt(state);
  if (lastDay && now.getTime() >= lastDay.getTime()) {
    return lastDayStillOwed(state, lastDay) ? "last_day" : "none";
  }
  const due = nextReminderDue(state, settings);
  return due && now.getTime() >= due.getTime() ? "remind" : "none";
}

export type PaymentReminderStamp =
  | { payment_reminder_last_at: string; payment_reminder_count: number }
  | { last_day_reminder_at: string };

export function reminderStamp(
  plan: Exclude<PaymentReminderPlan, "none">,
  remindersSent: number,
  now: Date,
): PaymentReminderStamp {
  return plan === "last_day"
    ? { last_day_reminder_at: now.toISOString() }
    : { payment_reminder_last_at: now.toISOString(), payment_reminder_count: remindersSent + 1 };
}

export type PaymentReminderView = {
  via: "payment_reminder" | "payment_link_reminder";
  canRemind: boolean;
  sent: number;
  max: number;
  lastSentAt: string | null;
  lastDaySentAt: string | null;
  nextDueAt: string | null;
  nextIsLastDay: boolean;
};

export function paymentReminderView(
  via: PaymentReminderView["via"],
  state: PaymentReminderState | null,
  settings: PaymentReminderSettings,
): PaymentReminderView {
  if (!state) {
    return {
      via,
      canRemind: false,
      sent: 0,
      max: settings.maxReminders,
      lastSentAt: null,
      lastDaySentAt: null,
      nextDueAt: null,
      nextIsLastDay: false,
    };
  }
  const next = nextPaymentReminder(state, settings);
  return {
    via,
    canRemind: true,
    sent: state.remindersSent,
    max: settings.maxReminders,
    lastSentAt: latestSent(state)?.toISOString() ?? null,
    lastDaySentAt: state.lastDayReminderAt?.toISOString() ?? null,
    nextDueAt: next?.at.toISOString() ?? null,
    nextIsLastDay: next?.lastDay ?? false,
  };
}
