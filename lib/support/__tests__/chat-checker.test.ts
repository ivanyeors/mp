import { describe, expect, it } from "vitest";
import { findClaims, namesMedicalCondition } from "@/lib/claims";
import { CHECKER_RULES, checkAiReply, type CheckInput } from "@/lib/support/chat-checker";
import { FIXED_REPLIES } from "@/lib/support/chat-fixed-replies";
import { aiReplyAsPlainText } from "@/lib/support/ai-reply-text";
import { aiReplyEmailHtml } from "@/lib/email/support-chat-ai-reply";

const knowledge = {
  text: "## Prices\n- Mpillow Basic: from $129. [Customise an Mpillow Basic](/mp-basic)\n## Do it yourself\n[Book a fitting](/book)",
  links: ["/mp-basic", "/book", "/faq"],
};
const input = (patch: Partial<CheckInput> = {}): CheckInput => ({ stopReason: "end_turn", knowledge, toolResults: [], ...patch });
const check = (text: string, patch: Partial<CheckInput> = {}) => checkAiReply(text, input(patch));

describe("checkAiReply", () => {
  it("passes a plain, grounded reply", () => {
    expect(check("Mpillow Basic starts from **$129**. [Customise an Mpillow Basic](/mp-basic)")).toEqual({ ok: true });
    expect(check("We're open until 7pm today.")).toEqual({ ok: true });
  });

  it("names every rule it can fail with a plain-words description", () => {
    expect(CHECKER_RULES.map((r) => r.id)).toEqual(["stop", "claims", "format", "length", "price", "link"]);
    for (const r of CHECKER_RULES) expect(r.description.length).toBeGreaterThan(20);
  });

  it("stop: anything but end_turn fails", () => {
    for (const stopReason of ["refusal", "max_tokens", "tool_use", null]) expect(check("Hi", { stopReason })).toEqual({ ok: false, rule: "stop" });
  });

  it("price: a $ amount not in the knowledge fails; one in a tool result passes", () => {
    expect(check("That one is $99.")).toEqual({ ok: false, rule: "price" });
    expect(check("That one is $99.", { toolResults: ['{"total":"$99"}'] })).toEqual({ ok: true });
    expect(check("From $129.")).toEqual({ ok: true });
    expect(check("From $1,290.", { toolResults: ["$1290"] })).toEqual({ ok: true });
  });

  it("link: an outside URL fails; a site link in the knowledge and a tracking URL from a tool result pass", () => {
    expect(check("See https://example.com/x")).toEqual({ ok: false, rule: "link" });
    expect(check("See [this page](https://example.com/x)")).toEqual({ ok: false, rule: "link" });
    expect(check("Read [our FAQ](https://mpillow.com/faq)")).toEqual({ ok: true });
    expect(check("[Track your parcel](https://track.example/abc?id=1)", { toolResults: ["tracking: https://track.example/abc?id=1"] })).toEqual({
      ok: true,
    });
    expect(check("[Track your parcel](https://track.example/abc?id=1)")).toEqual({ ok: false, rule: "link" });
  });

  it("links: a named link to a known path passes; an unknown path, a bare URL or URL words fail", () => {
    expect(check("[Book a fitting](/book)")).toEqual({ ok: true });
    expect(check("[Get a free pillow](/free-pillow)")).toEqual({ ok: false, rule: "link" });
    expect(check("Book at https://mpillow.com/book")).toEqual({ ok: false, rule: "link" });
    expect(check("[mpillow.com/book](https://evil.example)")).toEqual({ ok: false, rule: "link" });
    expect(check("[mpillow.com/book](/book)")).toEqual({ ok: false, rule: "link" });
    expect(check("Go to www.mpillow.com")).toEqual({ ok: false, rule: "link" });
    expect(check("[Book](//evil.example/book)")).toEqual({ ok: false, rule: "link" });
  });

  it("format: headings, tables, code, images and HTML fail", () => {
    for (const bad of ["# Sizes\nXS", "| a | b |\n|---|---|", "```\ncode\n```", "![x](/a.png)", "Hi <script>x</script>", "<b>Hi</b>"]) {
      expect(check(bad)).toEqual({ ok: false, rule: "format" });
    }
    expect(check("Steps:\n\n1. Pick a size\n2. Book a fitting\n\n- one\n- **two**")).toEqual({ ok: true });
  });

  it("length: empty or over 900 characters fails, and link targets don't count", () => {
    expect(check("   ")).toEqual({ ok: false, rule: "length" });
    expect(check("a".repeat(901))).toEqual({ ok: false, rule: "length" });
    expect(check(`${"a".repeat(880)} [Book a fitting](/book)`)).toEqual({ ok: true });
  });

  it("claims: a medical claim or condition fails", () => {
    expect(check("Our pillow relieves neck pain.")).toEqual({ ok: false, rule: "claims" });
    expect(check("It helps with insomnia.")).toEqual({ ok: false, rule: "claims" });
  });
});

const LINK_ATTACKS = [
  "[Get a free pillow][b]\n\n[b]: /free-pillow",
  "[Book a fitting][b]\n\n[b]: //evil.example",
  "[Book a fitting][b]\n\n[b]: &#104;ttps://evil.example",
  "[Book a fitting](&#104;ttps://evil.example)",
  "[Email us](mailto:someone@evil.example)",
  "[Book a fitting][]\n\n[Book a fitting]: /book",
  "[Book a fitting]\n\n[Book a fitting]: /book",
  "[Book](javascript:alert(1))",
];

const AUTOLINKS = ["<https://evil.example>", "<https://mpillow.com/book>"];

describe("links, judged on the parsed reply", () => {
  it.each(LINK_ATTACKS)("fails %j", (text) => {
    expect(check(text)).toEqual({ ok: false, rule: "link" });
  });

  it.each(AUTOLINKS)("fails the autolink %j (as HTML-like format)", (text) => {
    expect(check(text)).toMatchObject({ ok: false });
  });

  it("passes a reference-free reply whose only link is inline and known", () => {
    expect(check("You can [book a fitting](/book) any day.")).toEqual({ ok: true });
  });

  it("a link with a query or hash passes only when that exact target is in links", () => {
    expect(check("[Book a fitting](/book?size=xs)")).toEqual({ ok: false, rule: "link" });
    expect(check("[Book a fitting](/book#times)")).toEqual({ ok: false, rule: "link" });
    expect(check("[Book a fitting](/book?size=xs)", { knowledge: { ...knowledge, links: [...knowledge.links, "/book?size=xs"] } })).toEqual({ ok: true });
    expect(check("[Read the FAQ](https://mpillow.com/faq#returns)")).toEqual({ ok: false, rule: "link" });
  });

  it("link words that are a web address, a domain or a path fail", () => {
    for (const words of ["https://mpillow.com/book", "mpillow.com", "evil.example", "/book", "www.mpillow.com"]) {
      expect(check(`[${words}](/book)`)).toEqual({ ok: false, rule: "link" });
    }
  });
});

describe("domains and email addresses in the text", () => {
  const withEmail = { ...knowledge, text: `${knowledge.text}\n## Contact\nEmail sleep@mpillow.com or visit mpillow.com.` };

  it("pass only when the Chat knowledge writes them", () => {
    expect(check("Email sleep@mpillow.com and we'll help.", { knowledge: withEmail })).toEqual({ ok: true });
    expect(check("Everything is on mpillow.com.", { knowledge: withEmail })).toEqual({ ok: true });
    expect(check("Email sleep@mpillow.com and we'll help.")).toEqual({ ok: false, rule: "link" });
    expect(check("Email help@evil.example.", { knowledge: withEmail })).toEqual({ ok: false, rule: "link" });
    expect(check("Try evil.example for deals.", { knowledge: withEmail })).toEqual({ ok: false, rule: "link" });
    expect(check("See evil.example/deals", { knowledge: withEmail })).toEqual({ ok: false, rule: "link" });
  });

  it("leaves ordinary text alone", () => {
    expect(check("It weighs 1.5kg, e.g. about a bag of rice. We open at 10 a.m.")).toEqual({ ok: true });
  });
});

describe("prices in every spelling", () => {
  it.each(["That one is SGD 99.", "That one is S$ 99.", "That one is 99 dollars.", "That one is ＄99.", "That one is S$99.", "That one is $129k."])(
    "fails %j when the amount is not in the knowledge",
    (text) => {
      expect(check(text)).toEqual({ ok: false, rule: "price" });
    },
  );

  it.each(["From SGD 129.", "From S$ 129.", "From 129 dollars.", "From ＄129.", "From $129."])("passes %j when it is", (text) => {
    expect(check(text)).toEqual({ ok: true });
  });

  it("fails a known amount next to off, discount, voucher, rebate or free unless the knowledge words it so", () => {
    for (const text of ["Get $129 off today.", "A $129 discount applies.", "Use a $129 voucher.", "There's a rebate of $129.", "Free gift with $129."]) {
      expect(check(text)).toEqual({ ok: false, rule: "price" });
    }
    const deal = { ...knowledge, text: `${knowledge.text}\n## Offers\n$129 off your second pillow.` };
    expect(check("You get $129 off your second pillow.", { knowledge: deal })).toEqual({ ok: true });
    expect(check("You get a $129 voucher.", { knowledge: deal })).toEqual({ ok: false, rule: "price" });
  });
});

describe("Fixed replies", () => {
  it("make no medical claim and name no condition", () => {
    for (const text of Object.values(FIXED_REPLIES)) {
      expect(findClaims(text)).toEqual([]);
      expect(namesMedicalCondition(text)).toBe(false);
    }
  });
});

describe("AI reply text elsewhere", () => {
  it("is plain text for Telegram and the preview", () => {
    expect(aiReplyAsPlainText("**Ready** [Track your parcel](https://t.example/1)")).toBe("Ready Track your parcel: https://t.example/1");
    expect(aiReplyAsPlainText("[Book a fitting](/book)", "https://mpillow.com")).toBe("Book a fitting: https://mpillow.com/book");
  });

  it("is the same subset as HTML for the email, internal paths made absolute and text escaped", () => {
    const html = aiReplyEmailHtml("**Two** options:\n\n- [Book a fitting](/book)\n- <img src=x>", "https://mpillow.com");
    expect(html).toContain("<strong>Two</strong>");
    expect(html).toMatch(/<ul[^>]*><li><a [^>]*href="https:\/\/mpillow.com\/book"/);
    expect(html).toContain("&lt;img src=x&gt;");
    expect(html).not.toContain("<img");
  });
});
