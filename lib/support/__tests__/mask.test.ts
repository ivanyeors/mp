import { describe, expect, it } from "vitest";
import { CARD_REMOVED, maskSensitive } from "@/lib/support/mask";

const DOUBLED = [0, 2, 4, 6, 8, 1, 3, 5, 7, 9];

function luhnOracle(digits: string): boolean {
  const reversed = [...digits].reverse().map(Number);
  const total = reversed.reduce((sum, d, i) => sum + (i % 2 === 0 ? d : DOUBLED[d]), 0);
  return total % 10 === 0;
}

type OracleGroup = { start: number; end: number };

function isDigit(ch: string | undefined): boolean {
  return ch !== undefined && ch >= "0" && ch <= "9";
}

function blanksFrom(text: string, at: number): number {
  let n = 0;
  while (text[at + n] === " " || text[at + n] === "\t") n++;
  return n;
}

function separatorLength(text: string, at: number): number {
  const blanks = blanksFrom(text, at);
  if (blanks >= 1 && blanks <= 3 && isDigit(text[at + blanks])) return blanks;
  let p = at;
  if (text[p] === " ") p++;
  if (text[p] === "-" || text[p] === ".") {
    p++;
    if (text[p] === " ") p++;
    if (isDigit(text[p])) return p - at;
  }
  p = at + blanks;
  if (text[p] === "\r") p++;
  if (text[p] !== "\n") return 0;
  p++;
  p += blanksFrom(text, p);
  return isDigit(text[p]) ? p - at : 0;
}

function runsOracle(text: string): OracleGroup[][] {
  const runs: OracleGroup[][] = [];
  let at = 0;
  let run: OracleGroup[] = [];
  while (at < text.length) {
    if (!isDigit(text[at])) {
      at++;
      continue;
    }
    const start = at;
    while (isDigit(text[at])) at++;
    run.push({ start, end: at });
    const sep = separatorLength(text, at);
    if (sep > 0 && isDigit(text[at + sep])) {
      at += sep;
      continue;
    }
    runs.push(run);
    run = [];
  }
  return runs;
}

type Window = { text: string; digits: string; passes: boolean };

function alignedWindows(text: string): Window[] {
  const windows: Window[] = [];
  for (const run of runsOracle(text)) {
    for (let i = 0; i < run.length; i++) {
      for (let j = i; j < run.length; j++) {
        const digits = run
          .slice(i, j + 1)
          .map((g) => text.slice(g.start, g.end))
          .join("");
        if (digits.length < 13 || digits.length > 19) continue;
        windows.push({ text: text.slice(run[i].start, run[j].end), digits, passes: luhnOracle(digits) });
      }
    }
  }
  return windows;
}

function passing(text: string): string[] {
  return alignedWindows(text)
    .filter((w) => w.passes)
    .map((w) => w.text);
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("the test's own Luhn oracle", () => {
  it("agrees with known card test numbers and known failures", () => {
    for (const valid of ["4111111111111111", "5500000000000004", "378282246310005", "4111111111111111110"]) {
      expect(luhnOracle(valid)).toBe(true);
    }
    for (const invalid of ["1234567890123456", "4111111111111112", "41111111111111112"]) {
      expect(luhnOracle(invalid)).toBe(false);
    }
  });
});

describe("maskSensitive masks a card that stands on its own", () => {
  it("masks a 16-digit card with spaces, dashes, dots or no separator", () => {
    expect(maskSensitive("my card is 4111 1111 1111 1111 thanks")).toBe("my card is [card number removed] thanks");
    expect(maskSensitive("4111-1111-1111-1111")).toBe("[card number removed]");
    expect(maskSensitive("4111.1111.1111.1111")).toBe("[card number removed]");
    expect(maskSensitive("4111111111111111")).toBe("[card number removed]");
    expect(maskSensitive("4111\t1111\t1111\t1111")).toBe("[card number removed]");
  });

  it("masks a card typed with double spaces, a spaced dash, or spaces around a line break", () => {
    expect(maskSensitive("4111  1111  1111 1111")).toBe("[card number removed]");
    expect(maskSensitive("4111   1111\t1111 \t1111")).toBe("[card number removed]");
    expect(maskSensitive("4111 - 1111 - 1111 - 1111")).toBe("[card number removed]");
    expect(maskSensitive("4111 .1111. 1111 -1111")).toBe("[card number removed]");
    expect(maskSensitive("4111 1111 \n 1111 1111")).toBe("[card number removed]");
    expect(maskSensitive("card:\n4111 1111\t\r\n\t1111 1111\nthanks")).toBe("card:\n[card number removed]\nthanks");
  });

  it("ends a run at a blank line, four spaces, or a dash with two spaces before it", () => {
    for (const text of ["4111 1111\n\n1111 1111", "4111 1111    1111 1111", "4111 1111  - 1111 1111", "4111 1111 --1111 1111"]) {
      expect(alignedWindows(text)).toEqual([]);
      expect(maskSensitive(text)).toBe(text);
    }
  });

  it("masks a 15-digit Amex-style number in 4-6-5 groups", () => {
    expect(passing("3782 822463 10005")).toEqual(["3782 822463 10005"]);
    expect(maskSensitive("amex 3782 822463 10005.")).toBe("amex [card number removed].");
  });

  it("masks a 19-digit Luhn-valid number", () => {
    expect(luhnOracle("4111111111111111110")).toBe(true);
    expect(maskSensitive("4111 1111 1111 1111 110")).toBe("[card number removed]");
    expect(maskSensitive("4111111111111111110")).toBe("[card number removed]");
  });

  it("masks a card typed over three lines, including a CRLF break", () => {
    expect(maskSensitive("4111\n1111 1111\n1111")).toBe("[card number removed]");
    expect(maskSensitive("4111 1111\r\n1111\r\n1111 exp 12/27")).toBe("[card number removed] exp 12/27");
  });

  it("masks the card under a 16-digit reference and leaves the reference, which fails Luhn and has no aligned Luhn window", () => {
    const text = "Order ref 1234567890123456\n4111 1111 1111 1111";
    expect(alignedWindows(text).map((w) => [w.digits, w.passes])).toEqual([
      ["1234567890123456", false],
      ["4111111111111111", true],
    ]);
    expect(maskSensitive(text)).toBe("Order ref 1234567890123456\n[card number removed]");
  });

  it("tests the card's own window even when a false hit starts in the reference before it and reaches into the card", () => {
    const text = "Order ref 123456789013\n4111 1111 1111 1111";
    expect(passing(text)).toEqual(["123456789013\n4111", "4111 1111 1111 1111"]);
    expect(maskSensitive(text)).toBe("Order ref [card number removed]");
  });

  it("masks the card after a 17-digit group that fails Luhn and is judged whole", () => {
    const text = "41111111111111112 4111 1111 1111 1111";
    expect(luhnOracle("41111111111111112")).toBe(false);
    expect(passing(text)).toEqual(["4111 1111 1111 1111"]);
    expect(maskSensitive(text)).toBe("41111111111111112 [card number removed]");
  });

  it("masks two different cards on adjacent lines, each on its own", () => {
    const text = "4111 1111 1111 1111\n5500 0000 0000 0004";
    expect(passing(text)).toEqual(["4111 1111 1111 1111", "5500 0000 0000 0004"]);
    expect(maskSensitive(text)).toBe("[card number removed]\n[card number removed]");
    expect(maskSensitive("card 4111 1111 1111 1111 and 5500 0000 0000 0004 too")).toBe(
      "card [card number removed] and [card number removed] too",
    );
  });

  it("masks a card followed by an expiry and a three-digit code and leaves the expiry and code", () => {
    const text = "4111 1111 1111 1111 12/27 123";
    expect(alignedWindows(text).map((w) => [w.digits, w.passes])).toEqual([
      ["4111111111111111", true],
      ["411111111111111112", false],
      ["11111111111112", false],
    ]);
    expect(maskSensitive(text)).toBe("[card number removed] 12/27 123");
  });

  it("masks a card on the line after a phone number and leaves the phone", () => {
    const text = "call 9123 4567\n4111 1111 1111 1111";
    expect(alignedWindows(text).map((w) => [w.digits, w.passes])).toEqual([
      ["9123456741111111", false],
      ["4567411111111111", false],
      ["4111111111111111", true],
    ]);
    expect(maskSensitive(text)).toBe("call 9123 4567\n[card number removed]");
  });
});

describe("maskSensitive leaves ordinary numbers exactly as typed", () => {
  const keep: [string, string][] = [
    ["an 8-digit phone", "phone 9123 4567"],
    ["a phone with country code", "+65 9123 4567"],
    ["two phone numbers in a row", "9123 4567 8123 4568"],
    ["two phone numbers with words between", "call +65 9123 4567 or 6123 4567"],
    ["an order number", "MP-20261217-0042"],
    ["an order number then a phone on the next line", "MP-20261217-0042\n9123 4567"],
    ["an order number then a phone on the same line", "MP-20261217-0042 9123 4567"],
    ["an order number then a phone after a double space", "MP-20261217-0042  9123 4567"],
    ["two phone numbers separated by a spaced dash", "9123 4567 - 8123 4568"],
    ["a postal code with a unit number and a price", "Singapore 238823 #05-12, $129.90"],
    ["a date and time", "17.12.2026 14:30"],
    ["a 12-digit tracking number", "Tracking 123456789012"],
    ["16 digits that fail Luhn with no aligned Luhn window", "1234 5678 9012 3456"],
  ];

  it.each(keep)("leaves %s", (_name, text) => {
    expect(passing(text)).toEqual([]);
    expect(maskSensitive(text)).toBe(text);
  });

  it("confirms the windows of the order number and phone were tested and failed Luhn", () => {
    expect(alignedWindows("MP-20261217-0042\n9123 4567").map((w) => [w.digits, w.passes])).toEqual([
      ["2026121700429123", false],
    ]);
    expect(alignedWindows("MP-20261217-0042  9123 4567").map((w) => [w.digits, w.passes])).toEqual([
      ["2026121700429123", false],
    ]);
    expect(alignedWindows("9123 4567 8123 4568").map((w) => [w.digits, w.passes])).toEqual([
      ["9123456781234568", false],
    ]);
    expect(alignedWindows("9123 4567 - 8123 4568").map((w) => [w.digits, w.passes])).toEqual([
      ["9123456781234568", false],
    ]);
    expect(alignedWindows("1234 5678 9012 3456").map((w) => [w.digits, w.passes])).toEqual([
      ["1234567890123456", false],
    ]);
  });
});

describe("maskSensitive, accepted misses and over-masks on record", () => {
  it("accepted miss by the owner's choice on 2026-12-18: a stray digit glued onto the last group means the card's own window is never judged", () => {
    const text = "5500 0000 0000 00041";
    expect(alignedWindows(text).map((w) => [w.digits, w.passes])).toEqual([
      ["55000000000000041", false],
      ["0000000000041", false],
    ]);
    expect(maskSensitive(text)).toBe(text);
  });

  it("accepted miss by the owner's choice on 2026-12-18: with 4111 1111 1111 11112 only an unrelated 13-digit window happens to pass, so the first group stays visible", () => {
    const text = "4111 1111 1111 11112";
    expect(alignedWindows(text).map((w) => [w.digits, w.passes])).toEqual([
      ["41111111111111112", false],
      ["1111111111112", true],
    ]);
    expect(maskSensitive(text)).toBe("4111 [card number removed]");
  });

  it("accepted miss by the owner's choice on 2026-12-18: stray digits glued onto the first group leave the card visible", () => {
    const text = "124111 1111 1111 1111";
    expect(alignedWindows(text).map((w) => [w.digits, w.passes])).toEqual([
      ["12411111111111", false],
      ["124111111111111111", false],
    ]);
    expect(maskSensitive(text)).toBe(text);
  });

  it("accepted by the owner's choice on 2026-12-18: a lone unbroken 16-digit reference that passes Luhn is masked", () => {
    expect(luhnOracle("4111111111111111")).toBe(true);
    expect(maskSensitive("Order ref 4111111111111111")).toBe("Order ref [card number removed]");
  });
});

describe("maskSensitive, NRIC", () => {
  it("replaces an NRIC or FIN in any case", () => {
    expect(maskSensitive("NRIC s1234567d please")).toBe("NRIC [NRIC removed] please");
    expect(maskSensitive("FIN G7654321X")).toBe("FIN [NRIC removed]");
  });
});

describe("maskSensitive against a brute-force oracle", () => {
  const SEPARATORS = [" ", "  ", "   ", "\t", " \t ", "-", ".", " - ", " -", ". ", "\n", " \n ", "\t\r\n  ", "\n\n", "    ", "/"];

  it("on 2,000 seeded random strings with mixed separators, leaves the text unchanged without an aligned Luhn window and removes every one otherwise", () => {
    const random = mulberry32(20261218);
    const int = (lo: number, hi: number) => lo + Math.floor(random() * (hi - lo + 1));
    let unchanged = 0;
    let masked = 0;
    for (let n = 0; n < 2000; n++) {
      const groups = Array.from({ length: int(2, 6) }, () =>
        Array.from({ length: int(1, 8) }, () => String(int(0, 9))).join(""),
      );
      const text = groups.reduce((joined, g) => joined + SEPARATORS[int(0, SEPARATORS.length - 1)] + g);
      const runs = runsOracle(text);
      const hits = passing(text);
      const out = maskSensitive(text);
      if (hits.length === 0) {
        expect(out).toBe(text);
        unchanged++;
      } else {
        expect(out).toContain(CARD_REMOVED);
        for (const hit of hits) expect(out.includes(hit), `${text} -> ${out} kept ${hit}`).toBe(false);
        const covered = new Set<number>();
        let offset = 0;
        for (const run of runs) {
          for (let i = 0; i < run.length; i++) {
            for (let j = i; j < run.length; j++) {
              const digits = groups.slice(offset + i, offset + j + 1).join("");
              if (digits.length >= 13 && digits.length <= 19 && luhnOracle(digits)) {
                for (let k = i; k <= j; k++) covered.add(offset + k);
              }
            }
          }
          offset += run.length;
        }
        expect(offset).toBe(groups.length);
        const left = out.split(CARD_REMOVED).join(" ").match(/\d+/g) ?? [];
        expect(left, `${text} -> ${out}`).toEqual(groups.filter((_, k) => !covered.has(k)));
        masked++;
      }
    }
    expect(unchanged).toBeGreaterThan(200);
    expect(masked).toBeGreaterThan(200);
  });
});

describe("maskSensitive cost", () => {
  it("masks 2,000 characters of single-digit groups in well under 100 ms", () => {
    const run = Array.from({ length: 1000 }, (_, i) => String((i * 7) % 10)).join(" ");
    expect(run.length).toBeGreaterThanOrEqual(1999);
    const started = performance.now();
    maskSensitive(run);
    maskSensitive(run.replace(/ /g, ""));
    expect(performance.now() - started).toBeLessThan(100);
  });
});
