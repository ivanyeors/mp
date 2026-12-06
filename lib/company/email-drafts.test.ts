import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BRAND } from "@/lib/email/theme";

const COMPANY = join(process.cwd(), "company");
const files = [
  ...readdirSync(COMPANY).filter((f) => f.endsWith(".md")).map((f) => join(COMPANY, f)),
  ...readdirSync(join(COMPANY, "agents")).map((f) => join(COMPANY, "agents", f)),
];
const read = (path: string) => readFileSync(path, "utf8");

const ASKS_FOR_A_CALL = /\b(?:book|ask(?:ing)? for|request|offer|propose|suggest|arrange|schedule|set up)\b[^.;]{0,25}\b(?:video )?call\b/i;
const NEGATED = /\b(?:never|not|no)\b/i;

function callAsks(markdown: string): string[] {
  return markdown
    .replace(/\n[ \t]+/g, " ")
    .split(/\n|(?<=[.!?])\s+/)
    .filter((sentence) => {
      const match = ASKS_FOR_A_CALL.exec(sentence);
      return match !== null && !NEGATED.test(sentence.slice(0, match.index));
    });
}

describe("the email draft rules the agents are told", () => {
  it("are in the manual, and its filing rule points to them", () => {
    const manual = read(join(COMPANY, "manual.md"));
    expect(manual).toContain("\n## 6a. Email drafts\n");
    expect(manual).toMatch(/\n- Draft emails: [^\n]*\n[^\n]*Follow section 6a\./);
  });

  it("send every WhatsApp link to Mpillow's support number", () => {
    const wrong = files.flatMap((file) =>
      [...read(file).matchAll(/https?:\/\/wa\.me\/[^\s"'<>)\]]*/g)]
        .map((m) => m[0])
        .filter((url) => url !== BRAND.whatsapp)
        .map((url) => `${file.slice(COMPANY.length + 1)}: ${url}`),
    );
    expect(wrong).toEqual([]);
  });

  it("have Business Development close its emails with the website and WhatsApp", () => {
    const bd = read(join(COMPANY, "agents", "bd.md"));
    expect(bd).toContain('<a href="https://mpillow.com">mpillow.com</a>');
    expect(bd).toContain(`<a href="${BRAND.whatsapp}">`);
  });

  it("never have Business Development ask for a call", () => {
    expect(callAsks(read(join(COMPANY, "agents", "bd.md")))).toEqual([]);
  });
});

describe("callAsks", () => {
  it("finds the asks the founder ruled out", () => {
    expect(callAsks("Draft a follow-up asking for the next step (call, samples, volumes).")).toHaveLength(1);
    expect(callAsks('Next is: send a named draft, mark a brief "pursue", or book a call. Never "follow up".')).toEqual([
      'Next is: send a named draft, mark a brief "pursue", or book a call.',
    ]);
    expect(callAsks("Suggest a quick video call next week.")).toHaveLength(1);
  });

  it("lets the rule itself and unrelated uses of the word stand", () => {
    expect(
      callAsks(
        "- No calls. Never ask for a call, video call or meeting.\n  When you read it back, it must not ask for a call either.\n- Pricing is the founder's call.",
      ),
    ).toEqual([]);
  });
});
