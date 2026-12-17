const CARD_LIKE = /(?<![\d-])\d(?:[ -]?\d){12,18}(?![\d])/g;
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

export function maskSensitive(text: string): string {
  return text
    .replace(CARD_LIKE, (run) => {
      const digits = run.replace(/[ -]/g, "");
      return digits.length >= 13 && digits.length <= 19 && passesLuhn(digits) ? CARD_REMOVED : run;
    })
    .replace(NRIC_LIKE, NRIC_REMOVED);
}
