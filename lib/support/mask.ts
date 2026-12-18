export const EMAIL_OR_DOMAIN_IN_TEXT = /([\w.+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+)|(?<![a-z0-9-])(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/\S*)?(?![\w@-])/gi;

const DIGIT_RUN = /\d+(?:(?:[ \t]{1,3}| ?[.-] ?|[ \t]*\r?\n[ \t]*)\d+)*/g;
const CARD_MIN = 13;
const CARD_MAX = 19;
const NRIC_LIKE = /\b[STFGM]\d{7}[A-Z]\b/gi;

export const CARD_REMOVED = "[card number removed]";
export const NRIC_REMOVED = "[NRIC removed]";

export function passesLuhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

type Group = { start: number; end: number; digits: string };

function groupsOf(run: string): Group[] {
  return [...run.matchAll(/\d+/g)].map((m) => ({
    start: m.index ?? 0,
    end: (m.index ?? 0) + m[0].length,
    digits: m[0],
  }));
}

function cardWindows(groups: Group[]): [number, number][] {
  const windows: [number, number][] = [];
  for (let first = 0; first < groups.length; first++) {
    let digits = "";
    for (let last = first; last < groups.length; last++) {
      digits += groups[last].digits;
      if (digits.length > CARD_MAX) break;
      if (digits.length >= CARD_MIN && passesLuhn(digits)) windows.push([first, last]);
    }
  }
  return windows;
}

function overlapsMerged(windows: [number, number][]): [number, number][] {
  const merged: [number, number][] = [];
  for (const [first, last] of windows.sort((a, b) => a[0] - b[0])) {
    const prev = merged[merged.length - 1];
    if (prev && first <= prev[1]) prev[1] = Math.max(prev[1], last);
    else merged.push([first, last]);
  }
  return merged;
}

function maskRun(run: string): string {
  const groups = groupsOf(run);
  let out = "";
  let from = 0;
  for (const [first, last] of overlapsMerged(cardWindows(groups))) {
    out += run.slice(from, groups[first].start) + CARD_REMOVED;
    from = groups[last].end;
  }
  return out + run.slice(from);
}

export function maskSensitive(text: string): string {
  return text.replace(DIGIT_RUN, maskRun).replace(NRIC_LIKE, NRIC_REMOVED);
}
