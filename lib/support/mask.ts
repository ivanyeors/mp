const DIGIT_RUN = /\d+(?:(?:[ \t.-]{1,3}|[ \t]*\r?\n[ \t]*)\d+)*/g;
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

function cardSpans(run: string): [number, number][] {
  const groups: Group[] = [...run.matchAll(/\d+/g)].map((m) => ({ start: m.index ?? 0, end: (m.index ?? 0) + m[0].length, digits: m[0] }));
  const spans: [number, number][] = [];
  let i = 0;
  while (i < groups.length) {
    const found = alignedCard(groups, i) ?? cardInside(groups[i]);
    if (found) {
      spans.push(found.span);
      i = found.next;
    } else i += 1;
  }
  return spans;
}

function alignedCard(groups: Group[], i: number): { span: [number, number]; next: number } | null {
  for (let j = groups.length - 1; j >= i; j--) {
    const digits = groups.slice(i, j + 1).map((g) => g.digits).join("");
    if (digits.length >= CARD_MIN && digits.length <= CARD_MAX && passesLuhn(digits)) return { span: [groups[i].start, groups[j].end], next: j + 1 };
  }
  return null;
}

function cardInside(group: Group): { span: [number, number]; next: number } | null {
  if (group.digits.length <= CARD_MIN) return null;
  for (let len = Math.min(CARD_MAX, group.digits.length); len >= CARD_MIN; len--) {
    for (let at = 0; at + len <= group.digits.length; at++) {
      if (passesLuhn(group.digits.slice(at, at + len))) return { span: [group.start + at, group.start + at + len], next: Infinity };
    }
  }
  return null;
}

function maskRun(run: string): string {
  let out = "";
  let from = 0;
  for (const [start, end] of cardSpans(run)) {
    out += run.slice(from, start) + CARD_REMOVED;
    from = end;
  }
  return out + run.slice(from);
}

export function maskSensitive(text: string): string {
  return text.replace(DIGIT_RUN, maskRun).replace(NRIC_LIKE, NRIC_REMOVED);
}
