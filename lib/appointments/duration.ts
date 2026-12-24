export type DurationPhrases = { hoursMany: string; minutesMany: string };

export function durationPhrase(minutes: number, phrases: DurationPhrases): string {
  return minutes % 60 === 0 && minutes > 60
    ? phrases.hoursMany.replace("{n}", String(minutes / 60))
    : phrases.minutesMany.replace("{n}", String(minutes));
}

export function formatMinutes(total: number): string {
  const whole = Math.round(total);
  const hours = Math.floor(whole / 60);
  const minutes = whole % 60;
  return [hours ? `${hours} h` : "", minutes || !hours ? `${minutes} min` : ""].filter(Boolean).join(" ");
}
