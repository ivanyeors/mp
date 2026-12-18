import { describe, expect, it } from "vitest";
import { findClaims, namesMedicalCondition } from "@/lib/claims";
import { CHECKER_RULES, checkAiReply, JOINING_WORDS, NEGATIONS, newFacts, type CheckInput } from "@/lib/support/chat-checker";
import { CHAT_HARNESS_DIR, parseChatHarness } from "@/lib/support/chat-experts";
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
    expect(CHECKER_RULES.map((r) => r.id)).toEqual(["stop", "claims", "no_orders", "format", "length", "price", "link", "no_new_facts"]);
    for (const r of CHECKER_RULES) expect(r.description.length).toBeGreaterThan(20);
  });

  it("stop: anything but end_turn, or tool_use calling only offered tools, fails", () => {
    for (const stopReason of ["refusal", "max_tokens", "tool_use", null]) expect(check("Hi", { stopReason })).toEqual({ ok: false, rule: "stop" });
    const offeredTools = ["hand_off"];
    expect(check("Hi", { stopReason: "tool_use", toolCalls: ["hand_off"], offeredTools })).toEqual({ ok: true });
    expect(check("Hi", { stopReason: "tool_use", toolCalls: ["hand_off", "hand_off"], offeredTools })).toEqual({ ok: true });
    expect(check("Hi", { stopReason: "tool_use", toolCalls: ["hand_off", "refund"], offeredTools })).toEqual({ ok: false, rule: "stop" });
    expect(check("Hi", { stopReason: "tool_use", toolCalls: [], offeredTools })).toEqual({ ok: false, rule: "stop" });
    expect(check("Hi", { stopReason: "tool_use", toolCalls: ["hand_off"], offeredTools: [] })).toEqual({ ok: false, rule: "stop" });
    expect(check("Hi", { stopReason: "end_turn", toolCalls: ["hand_off"], offeredTools })).toEqual({ ok: false, rule: "stop" });
    expect(check("Hi", { stopReason: "max_tokens", toolCalls: ["hand_off"], offeredTools })).toEqual({ ok: false, rule: "stop" });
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
    expect(check("[Track your parcel](https://track.example/abc?id=1)", { trackingUrls: ["https://track.example/abc?id=1"] })).toEqual({
      ok: true,
    });
    expect(check("[Track your parcel](https://track.example/abc?id=1)")).toEqual({ ok: false, rule: "link" });
    expect(check("[Track your parcel](https://track.example/abc)", { trackingUrls: ["https://track.example/abc?id=1"] })).toEqual({
      ok: false,
      rule: "link",
    });
    expect(check("[Track your parcel](https://track.example/ab)", { trackingUrls: ["https://track.example/abc"] })).toEqual({
      ok: false,
      rule: "link",
    });
  });

  it("links: a named link to a known path passes; an unknown path, a bare URL or URL words fail", () => {
    expect(check("[Book a fitting](/book)")).toEqual({ ok: true });
    expect(check("[Get a free pillow](/free-pillow)")).toEqual({ ok: false, rule: "link" });
    expect(check("Book at https://mpillow.com/book")).toEqual({ ok: false, rule: "link" });
    expect(check("[mpillow.com/book](https://evil.example)")).toEqual({ ok: false, rule: "link" });
    expect(check("[mpillow.com/book](/book)")).toEqual({ ok: false, rule: "link" });
    expect(check("Go to www.mpillow.com/book")).toEqual({ ok: false, rule: "link" });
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
    for (const text of ["Choose your pillow.It was made for you.", "Use e.g. a towel.", "Come at 10.30am.", "We open at 10 a.m. sharp."]) {
      expect(check(text)).toEqual({ ok: true });
    }
  });

  it("always passes the site's own domain, which the role text names", () => {
    for (const text of ["Everything is on mpillow.com.", "Visit www.mpillow.com any time.", "Mpillow.com has it all."]) {
      expect(check(text)).toEqual({ ok: true });
    }
  });

  it("fails other domains, even split by emphasis", () => {
    for (const text of ["Try evil.example today.", "Try evil.com today.", "Try EVIL.COM today.", "Try evil**.**example today.", "Try *evil*.com today.", "Mail me at evil**@**evil.example."]) {
      expect(check(text)).toEqual({ ok: false, rule: "link" });
    }
  });

  it("judges prices on the block too, so emphasis cannot split an amount from its deal word", () => {
    expect(check("You get $1**29** off.")).toEqual({ ok: false, rule: "price" });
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

  const fitting = { ...knowledge, text: `${knowledge.text}\n## Fittings\nAdjustments cost $30 per visit; the first is free within 30 days.` };

  it.each([
    "The first adjustment is free within 30 days, then $30 per visit.",
    "Premium starts from $129 with free delivery.",
    "Feel free to pick the Premium at $129.",
    "Our offer: Premium from $129, the official price.",
    "A $129 pillow is an investment in your freedom to sleep well.",
    "The $129 offer stands, and $129 officially includes a fitting.",
  ])("passes %j: free, offer and official are not deal words", (text) => {
    expect(check(text, { knowledge: fitting })).toEqual({ ok: true });
  });

  it.each([
    "Get $129 off your next order.",
    "10% off your first order.",
    "Take 15 % discount today.",
    "A discount of $129 applies.",
    "Use a $129 voucher.",
    "There's a $129 rebate.",
    "You'll get a credit of $129.",
    "Get **$129** off your next order.",
  ])("fails %j while the knowledge states no such deal", (text) => {
    expect(check(text)).toEqual({ ok: false, rule: "price" });
  });

  it("passes a deal only when the knowledge states the same one", () => {
    const deals = { ...knowledge, text: `${knowledge.text}\n## Offers\n- **$129** off your next order.\n- 10% off your first order.\n- A discount of $129 for members.` };
    expect(check("You get $129 off your next order.", { knowledge: deals })).toEqual({ ok: true });
    expect(check("It's 10% off your first order.", { knowledge: deals })).toEqual({ ok: true });
    expect(check("Members get a discount of $129.", { knowledge: deals })).toEqual({ ok: true });
    expect(check("You get a $129 voucher.", { knowledge: deals })).toEqual({ ok: false, rule: "price" });
    expect(check("It's 20% off your first order.", { knowledge: deals })).toEqual({ ok: false, rule: "price" });
  });
});

describe("percentages", () => {
  it.each(["We can give you a discount of 10%.", "That's 10 percent off.", "You save 15% today.", "Here's a 10% voucher.", "Members save 10 per cent."])(
    "fails %j when the Chat knowledge states no such percentage",
    (text) => {
      expect(check(text)).toEqual({ ok: false, rule: "price" });
    },
  );

  it("passes a percentage the Chat knowledge states, whatever words surround it", () => {
    const offer = { ...knowledge, text: `${knowledge.text}\n## Offers\n10% off your first order.` };
    for (const text of ["It's 10% off your first order.", "That's 10 percent off.", "We can give you a discount of 10%."]) {
      expect(check(text, { knowledge: offer })).toEqual({ ok: true });
    }
    expect(check("You save 15% today.", { knowledge: offer })).toEqual({ ok: false, rule: "price" });
  });
});

describe("addresses, compared as whole tokens", () => {
  const contact = { ...knowledge, text: `${knowledge.text}\n## Contact\nEmail sleep@mpillow.com or order at mpillow.com.` };

  it.each(["You can order at pillow.com.", "Email p@mpillow.com.", "Try Evil.Com today.", "Try Pillow.Com today.", "Write to @evil.com today.", "See ...evil.com for more."])(
    "fails %j",
    (text) => {
      expect(check(text, { knowledge: contact })).toEqual({ ok: false, rule: "link" });
    },
  );

  it.each([
    "Choose your pillow.It was made for you.",
    "Please ask Mr.Tan about it.",
    "We close at 7 p.m. today.",
    "We ship to the U.S. too.",
    "Version v2.0 is out.",
    "Order at mpillow.com today.",
    "Email sleep@mpillow.com and we'll help.",
  ])("passes %j", (text) => {
    expect(check(text, { knowledge: contact })).toEqual({ ok: true });
  });
});

describe("Fixed replies", () => {
  it("make no medical claim and name no condition, read from company/chat/flags.md", () => {
    const harness = parseChatHarness(CHAT_HARNESS_DIR);
    if (!harness.ok) throw new Error(harness.problems.join("; "));
    const replies = [...Object.values(harness.flags), ...Object.values(harness.lines)].map((e) => e.reply);
    expect(replies).toHaveLength(7);
    for (const text of replies) {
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

describe("F3d: no_orders", () => {
  it.each([
    "You have no orders with us.",
    "You don't have any orders with us yet.",
    "I couldn't find any orders under your email.",
    "I can't find that order.",
    "I cannot locate an order with that number.",
    "There are no orders on your account.",
    "That order doesn't exist.",
    "No order was found under this email.",
    "We have no record of that order.",
    "I don't see any orders for you.",
    "You haven't placed any orders yet.",
    "There aren't any orders under this email.",
    "I wasn't able to find that order.",
    "I don't have any record of your order.",
  ])("refuses %j", (text) => {
    expect(check(text, { noOrdersRule: true })).toEqual({ ok: false, rule: "no_orders" });
  });

  it.each([
    "I can't see your orders in this chat. Sign in to see them: [Your orders](/account/orders)",
    "Your order is **Shipped**.",
    "You can't change the order here, but the team can.",
    "No, the order hasn't shipped yet.",
    "Orders usually arrive in 3 to 5 working days.",
    "Mpillow Basic starts from **$129**.",
    "I can't see your orders here. Sign in to see them: [Your orders](/account/orders)",
    "I can't see your order details in this chat.",
    "I'm sorry, I can't see your order from this chat.",
    "There is no minimum order for free delivery.",
    "We have no order limit.",
    "I can't find your order's tracking link yet, it hasn't shipped.",
    "If you can't find your order confirmation email, check spam.",
    "We don't have any minimum order for free delivery.",
    "You have no need to order a new cover.",
    "I see no reason your order would be late.",
  ])("passes %j in every state, including where the rule runs", (text) => {
    expect(check(text, { noOrdersRule: true, knowledge: { ...knowledge, links: [...knowledge.links, "/account/orders"] } })).toEqual({ ok: true });
    expect(check(text, { noOrdersRule: false, knowledge: { ...knowledge, links: [...knowledge.links, "/account/orders"] } })).toEqual({ ok: true });
  });

  it.each([
    "I can't see your order information in this chat. Sign in to see it: [Your orders](/account/orders)",
    "I can't see your orders right now. Sign in to see them: [Your orders](/account/orders)",
    "I can't see your orders without you signing in.",
    "I can't see your orders through this chat.",
    "I don't see your order marked as shipped yet.",
    "If you can't see your order in your account, sign in with the email you used at checkout.",
  ])("passes %j when the rule does not run (lookups off, or my_orders ran this turn)", (text) => {
    expect(check(text, { noOrdersRule: false, knowledge: { ...knowledge, links: [...knowledge.links, "/account/orders"] } })).toEqual({ ok: true });
  });

  it("does not run unless asked", () => {
    expect(check("You have no orders with us.")).toEqual({ ok: true });
  });
});

describe("F5: an outside link", () => {
  it("must equal a trackingUrl of this turn and be worded Track your parcel", () => {
    const trackingUrls = ["https://track.example/abc"];
    expect(check("[Track your parcel](https://track.example/abc)", { trackingUrls })).toEqual({ ok: true });
    expect(check("[track your parcel](https://track.example/abc)", { trackingUrls })).toEqual({ ok: true });
    expect(check("[Claim your refund](https://track.example/abc)", { trackingUrls })).toEqual({ ok: false, rule: "link" });
    expect(check("[Track your parcel](https://evil.example/x)", { trackingUrls, toolResults: ['{"name":"https://evil.example/x"}'] })).toEqual({
      ok: false,
      rule: "link",
    });
  });
});

describe("no_new_facts (slice 16, the Composer's reply)", () => {
  const A = "Delivery takes **3 to 5 working days** after your order ships. [Your orders](/mp-basic)";
  const B = "Mpillow Basic starts from **$129**. Email hello@mpillow.com or call +65 6123 4567 on Monday.";
  const wide = { ...knowledge, text: `${knowledge.text}\nEmail hello@mpillow.com or help@mpillow.com. $20 off. 10% less.` };
  const composed = (text: string) => check(text, { answers: [A, B], maxChars: 1500, knowledge: wide });

  it("passes a merge that keeps every figure, date, link, email and phone number", () => {
    expect(composed(`${A}\n\n${B}`)).toEqual({ ok: true });
    expect(composed("Mpillow Basic starts from **$129**, and delivery takes 3 to 5 working days after it ships. [Your orders](/mp-basic) Email hello@mpillow.com or call +65 6123 4567 on Monday.")).toEqual({ ok: true });
  });

  it.each([
    ["an added $20", "Mpillow Basic starts from $129, and you get $20 off today. Delivery takes 3 to 5 working days."],
    ["3 to 5 working days changed to 2 days", "Mpillow Basic starts from $129. Delivery takes 2 days."],
    ["a number word that is new", "Mpillow Basic starts from $129. Delivery takes two working days."],
    ["a new weekday", "Mpillow Basic starts from $129. Call us on Tuesday."],
    ["a new link target, words kept", "Delivery takes 3 to 5 working days. [Your orders](/book)"],
    ["a changed email", "Mpillow Basic starts from $129. Email help@mpillow.com."],
    ["a changed phone number", "Mpillow Basic starts from $129. Call +65 6123 4568."],
    ["a percentage", "Mpillow Basic starts from $129, 10% less than before."],
  ])("fails %s", (_label, text) => {
    expect(composed(text)).toEqual({ ok: false, rule: "no_new_facts" });
  });

  it("compares after trimming punctuation, markdown and case, and leaves list numbers out", () => {
    expect(newFacts("Email HELLO@mpillow.com. Delivery takes 3 to 5 working days (Monday).", [A, B])).toEqual([]);
    expect(newFacts("1. Email hello@mpillow.com.\n2. Call on **Monday**.", [B])).toEqual([]);
  });

  it("applies only when answers are given, and allows 1,500 characters for a merged reply", () => {
    expect(check("Delivery takes 2 days.")).toEqual({ ok: true });
    const long = `${"Mpillow Basic suits most sleepers. ".repeat(30)}`.trim();
    expect(long.length).toBeGreaterThan(900);
    expect(check(long)).toEqual({ ok: false, rule: "length" });
    expect(check(long, { answers: [long], maxChars: 1500 })).toEqual({ ok: true });
    expect(check(`${long} ${long}`, { answers: [long], maxChars: 1500 })).toEqual({ ok: false, rule: "length" });
  });
});

describe("a tracking link from an earlier AI reply (slice 16 follow-ups)", () => {
  const url = "https://track.example/123";
  it("passes when the chat already sent it; a new outside URL still fails", () => {
    expect(check(`[Track your parcel](${url})`, { trackingUrls: [url] })).toEqual({ ok: true });
    expect(check(`[Track your parcel](${url})`)).toEqual({ ok: false, rule: "link" });
    expect(check("[Track your parcel](https://evil.example/x)", { trackingUrls: [url] })).toEqual({ ok: false, rule: "link" });
  });
});

describe("no_new_facts, round 2: dates, leading zeros, units and vague quantities", () => {
  const facts = (text: string, answer: string) => newFacts(text, [answer]);

  it.each([
    ["3 June changed to 3 May", "Your order shipped on 3 June.", "Your order shipped on 3 May."],
    ["June changed to May 2027", "Delivery in June 2027.", "Delivery in May 2027."],
    ["June 3 changed to May 3", "It arrives June 3.", "It arrives May 3."],
    ["Monday changed to lower-case tuesday", "Come in on Monday.", "Come in on tuesday."],
    ["3 june (lower case) changed to 3 july", "It shipped on 3 june.", "It shipped on 3 july."],
    ["an order number's leading zeros dropped", "Your order MP-20261201-0010 is shipped.", "Your order MP-20261201-010 is shipped."],
    ["an order number cut to -10", "Your order MP-20261201-0010 is shipped.", "Your order MP-20261201-10 is shipped."],
    ["working days changed to weeks", "Delivery takes 3 to 5 working days.", "Delivery takes 3 to 5 weeks."],
    ["working days changed to within a week", "Delivery takes 3 to 5 working days.", "Delivery arrives within a week."],
    ["working days changed to a couple of days", "Delivery takes 3 to 5 working days.", "Delivery takes a couple of days."],
    ["a few added", "Delivery takes 3 to 5 working days.", "Delivery takes a few working days."],
    ["several added", "We reply in 1 working day.", "We reply in several working days."],
    ["hours changed to minutes", "We reply within 2 hours.", "We reply within 2 minutes."],
    ["a month added", "Points expire after 12 months.", "Points expire after a month."],
  ])("fails when %s", (_label, answer, text) => {
    expect(facts(text, answer)).not.toEqual([]);
  });

});

describe("no_new_facts, round 3: qualifiers, month-only May, clock times and abbreviations", () => {
  const facts = (text: string, answer: string) => newFacts(text, [answer]);

  it.each([
    ["working days loses its qualifier", "Delivery takes 3 to 5 working days.", "Delivery takes 3 to 5 days."],
    ["days gains a qualifier", "Delivery takes 3 to 5 days.", "Delivery takes 3 to 5 working days."],
    ["business days loses its qualifier", "We reply in 2 business days.", "We reply in 2 days."],
    ["June changed to a month-only May", "Restock is expected in June.", "Restock is expected in May."],
    ["early June changed to early May", "Restock is expected in early June.", "Restock is expected in early May."],
    ["mid-June changed to mid-May", "Restock is expected by mid-June.", "Restock is expected by mid-May."],
    ["a capitalised May mid-sentence", "We restock every spring.", "We restock every May."],
    ["lower-case may after a month lead", "Restock is expected in June.", "Restock is expected in may."],
    ["6pm changed to 6am", "We close at 6pm.", "We close at 6am."],
    ["6 pm changed to 6 a.m.", "We close at 6 pm.", "We close at 6 a.m."],
    ["10:30am changed to 10:30pm", "Fittings start at 10:30am.", "Fittings start at 10:30pm."],
    ["Tue changed to lower-case thu", "Open Tue.", "Open thu."],
    ["tues changed to fri", "Closed tues.", "Closed fri."],
    ["Dec changed to sept", "Ships 3 Dec.", "Ships 3 sept."],
    ["sat changed after on", "We're open on Fri.", "We're open on sat."],
    ["sun next to a day number", "Fitting on Fri 4.", "Fitting on sun 4."],
    ["mar next to a year", "Restock Apr 2027.", "Restock mar 2027."],
    ["next Mon added", "We'll call you soon.", "We'll call you next Mon."],
  ])("fails when %s", (_label, answer, text) => {
    expect(facts(text, answer)).not.toEqual([]);
  });

});

describe("no_new_facts, round 4: only the answers' words and a few joining words", () => {
  const facts = (text: string, ...answers: string[]) => newFacts(text, answers);
  const ORDERS = "Your order is **Shipped** and arrives in 3 to 5 working days.";
  const PRODUCT = "Most side sleepers suit size M. We do not ship on Sunday.";

  it.each([
    ["in Dec changed to in Jan", "Restock is due in Dec.", "Restock is due in Jan."],
    ["Mon to Fri changed to Mon to Sat", "We are open Mon to Fri.", "We are open Mon to Sat."],
    ["June changed to May at the start of a sentence", "June is our restock month.", "May is our restock month."],
    ["until noon changed to until midnight", "Fittings run until noon.", "Fittings run until midnight."],
    ["a negation dropped", "We do not ship on Sunday.", "We ship on Sunday."],
    ["a negation added", "We ship on Sunday.", "We do not ship on Sunday. We ship on Sunday."],
    ["a reworded sentence with a new ordinary word (accepted: it falls back)", "Delivery takes 3 to 5 working days.", "Delivery typically takes 3 to 5 working days."],
    ["a hyphenated new part", "Restock is due in June.", "Restock is due in mid-June."],
    ["an order number with a part changed", "Order MP-20261201-0010 is shipped.", "Order MP-20261201-0011 is shipped."],
    ["a range written with a dash", "Delivery takes 3 to 5 working days.", "Delivery takes 3-5 working days."],
  ])("fails when %s", (_label, answer, text) => {
    expect(facts(text, answer)).not.toEqual([]);
  });

  it("passes a merge built only from the answers' words and joining words", () => {
    expect(facts(`Firstly, ${ORDERS}\n\nAlso, ${PRODUCT}`, ORDERS, PRODUCT)).toEqual([]);
    expect(facts(`${PRODUCT} ${ORDERS}`, ORDERS, PRODUCT)).toEqual([]);
    expect(facts("Regarding your order: it is **shipped** and arrives in 3 to 5 working days.", ORDERS)).toEqual([]);
  });

  it("counts every negation across both answers", () => {
    expect(facts(`${ORDERS} ${PRODUCT}`, ORDERS, PRODUCT)).toEqual([]);
    expect(facts("We don't ship on Sunday. We can't, sorry.", "We don't ship on Sunday.", "We can't, sorry.")).toEqual([]);
    expect(facts("We don't ship on Sunday.", "We don't ship on Sunday.", "We can't, sorry.")).not.toEqual([]);
  });
});

describe("the joining words carry no fact", () => {
  const FORBIDDEN = [
    ...NEGATIONS, "n't", "may", "no", "not", "never", "none", "nothing",
    "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "twenty", "hundred", "thousand",
    "once", "twice", "half", "dozen", "few", "couple", "several", "many", "some", "most", "all", "every", "each", "more", "less", "least", "within", "over", "under", "up", "until", "by",
    "second", "seconds", "minute", "minutes", "hour", "hours", "day", "days", "week", "weeks", "fortnight", "month", "months", "year", "years", "working", "business",
    "today", "tonight", "tomorrow", "yesterday", "weekday", "weekend", "noon", "midnight", "morning", "evening", "am", "pm",
    "january", "february", "march", "april", "june", "july", "august", "september", "october", "november", "december",
    "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec",
    "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "mon", "tue", "tues", "wed", "thu", "thur", "thurs", "fri", "sat", "sun",
    "free", "price", "prices", "cost", "costs", "discount", "off", "refund", "dollar", "dollars", "sgd", "cent", "cents", "percent",
    "mpillow", "basic", "premium", "mbolster", "pillow", "pillows", "bolster", "cover", "size", "fitting",
    "first", "third", "next", "this", "last", "both", "plus", "only",
    "none", "neither", "nor", "nobody", "nowhere", "non",
    "about", "around", "roughly", "approximately", "nearly", "almost", "just",
  ];

  it("holds no negation, number, quantity, time unit, month, weekday, am/pm, price or product word", () => {
    expect(JOINING_WORDS.filter((w) => FORBIDDEN.includes(w))).toEqual([]);
    expect(JOINING_WORDS.every((w) => /^[a-z]+$/.test(w))).toBe(true);
  });
});

describe("no_new_facts, round 5: whole answer words, more negations, signs before numbers, link pairs", () => {
  const facts = (text: string, ...answers: string[]) => newFacts(text, answers);

  it.each([
    ["non-refundable cut to refundable", "The fitting fee is non-refundable.", "The fitting fee is refundable."],
    ["hassle-free cut to free", "Returns are hassle-free within 30 days.", "Returns are free within 30 days."],
    ["None dropped", "None of our pillows contain latex.", "Our pillows contain latex."],
    ["neither dropped", "It is neither firm nor soft.", "It is firm and soft."],
    ["nothing dropped", "Nothing is charged for a re-adjustment.", "A re-adjustment is charged."],
    ["< dropped before a number", "Delivery takes <3 working days.", "Delivery takes 3 working days."],
    ["~ dropped before a number", "It weighs ~3 kg.", "It weighs 3 kg."],
    ["about added before a number", "Delivery takes 3 working days.", "Delivery takes about 3 working days."],
    ["mid-June made from June", "Restock is due in June.", "Restock is due in mid-June."],
    ["< added before a price", "The Mpillow Basic is from $129.", "The Mpillow Basic is <$129."],
    ["~ added before a price", "The Mpillow Basic is from $129.", "The Mpillow Basic is ~$129."],
    ["< added before an S$ price", "The Mpillow Basic is from S$129.", "The Mpillow Basic is <S$129."],
    ["< dropped before a price", "The fee is <$30.", "The fee is $30."],
  ])("fails when %s", (_label, answer, text) => {
    expect(facts(text, answer)).not.toEqual([]);
  });

  it("fails when a link's words move to another answer's target", () => {
    const A = "See [Your orders](/account/orders).";
    const B = "Then [Book a fitting](/appointments).";
    expect(facts("See [Your orders](/appointments). Then [Book a fitting](/account/orders).", A, B)).not.toEqual([]);
    expect(facts(`${A} ${B}`, A, B)).toEqual([]);
  });

  it.each([
    ["an unchanged non-refundable", "The fitting fee is non-refundable.", "The fitting fee is non-refundable."],
    ["an unchanged <3 working days", "Delivery takes <3 working days.", "Delivery takes <3 working days."],
    ["an unchanged None", "None of our pillows contain latex.", "None of our pillows contain latex."],
    ["an unchanged <$129", "The Mpillow Basic is <$129.", "The Mpillow Basic is <$129."],
    ["an unchanged from $129", "The Mpillow Basic is from $129.", "The Mpillow Basic is from $129."],
  ])("passes %s", (_label, answer, text) => {
    expect(facts(text, answer)).toEqual([]);
  });
});
