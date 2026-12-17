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

type Digits = { text: string; at: number[]; first: number[]; last: number[] };

function digitsOf(run: string): Digits {
  const d: Digits = { text: "", at: [], first: [], last: [] };
  for (const m of run.matchAll(/\d+/g)) {
    const from = d.text.length;
    for (let k = 0; k < m[0].length; k++) d.at.push((m.index ?? 0) + k);
    d.text += m[0];
    for (let k = from; k < d.text.length; k++) {
      d.first.push(from);
      d.last.push(d.text.length - 1);
    }
  }
  return d;
}

function markCardsAnywhere(d: Digits, masked: boolean[]): void {
  let k = 0;
  while (k < d.text.length) {
    let hit = -1;
    for (let len = CARD_MAX; len >= CARD_MIN && hit < 0; len--) {
      const end = k + len - 1;
      if (end < d.text.length && passesLuhn(d.text.slice(k, end + 1))) hit = end;
    }
    if (hit < 0) {
      k += 1;
      continue;
    }
    masked.fill(true, d.first[k], d.last[hit] + 1);
    k = d.last[hit] + 1;
  }
}

function cardSpans(run: string): [number, number][] {
  const d = digitsOf(run);
  if (d.text.length < CARD_MIN) return [];
  const masked: boolean[] = new Array(d.text.length).fill(false);
  markCardsAnywhere(d, masked);
  const spans: [number, number][] = [];
  for (let k = 0; k < masked.length; k++) {
    if (!masked[k]) continue;
    let end = k;
    while (end + 1 < masked.length && masked[end + 1]) end += 1;
    spans.push([d.at[k], d.at[end] + 1]);
    k = end;
  }
  return spans;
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
