import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildSettingsBreadcrumbs } from "@/components/settings/settings-breadcrumbs";
import { NAV_GROUPS } from "@/components/settings/settings-sidebar-nav";
import { CHAT_AI_DEFAULTS } from "@/lib/ai/chat-settings";
import { permissionForHref } from "@/lib/auth/permissions";
import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";
import { canSee, previousMonths } from "@/lib/support/chat-agents";
import { CHECKER_RULES } from "@/lib/support/chat-checker";
import { CHAT_HARNESS_DIR, parseChatHarness, type ChatHarness } from "@/lib/support/chat-experts";
import { singaporeMonth, summariseExpertFigures } from "@/lib/support/chat-figures";
import { ROUTER_MAX_MESSAGES } from "@/lib/support/chat-router";
import { FIXED_REPLIES } from "@/lib/support/chat-fixed-replies";
import { GATE_RULES } from "@/lib/support/chat-gate";
import { groupTopicMonths, type TopicMonthRow } from "@/lib/support/chat-topic-months";
import { CHAT_TOPICS } from "@/lib/support/chat-topics";
import { withLocale } from "@/lib/i18n/routing";

const h = vi.hoisted(() => ({ permissions: new Set<string>(), asked: [] as string[], db: {} as FakeDb }));

vi.mock("@/lib/auth/admin", () => ({
  requireAdminPage: vi.fn(async (permission: string) => {
    h.asked.push(permission);
    if (!h.permissions.has(permission)) throw new Error(`REDIRECT /settings?denied=${permission}`);
    return { permissions: h.permissions };
  }),
  assertAdmin: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ supabaseAdmin: () => fakeSupabaseAdmin(h.db) }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
  usePathname: () => "/en-US/settings/company/agents",
  useParams: () => ({ lang: "en-US" }),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const { WebsiteChat } = await import("../website-chat");
const { chatAgentPath, fmtMonth } = await import("../format");
const withLocaleHref = (path: string) => withLocale(path, "en-US");
const { ChatAgentDetail } = await import("../chat-agent-detail");
const { default: ChatAgentPage } = await import("../chat/[id]/page");
const { default: AgentsPage } = await import("../page");
const { default: ChatIndexPage } = await import("../chat/page");
const { expertRequest } = await import("@/lib/support/chat-ai");

const dirs: string[] = [];
function harnessDir(edit: (dir: string) => void = () => {}): string {
  const dir = mkdtempSync(join(tmpdir(), "agents-chat-"));
  dirs.push(dir);
  cpSync(CHAT_HARNESS_DIR, dir, { recursive: true });
  edit(dir);
  return dir;
}
const editFile = (dir: string, file: string, change: (text: string) => string) => {
  const path = join(dir, file);
  const before = readFileSync(path, "utf8");
  const after = change(before);
  if (after === before) throw new Error(`the edit to ${file} changed nothing`);
  writeFileSync(path, after);
};
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

const month = "2026-12";
const section = (harness: ChatHarness) =>
  renderToStaticMarkup(<WebsiteChat harness={harness} figures={[]} settings={{ values: CHAT_AI_DEFAULTS, read: true }} month={month} locale="en-US" />);

const ok = (harness: ChatHarness) => {
  if (!harness.ok) throw new Error(`fixture harness is broken: ${harness.problems.join("; ")}`);
  return harness;
};

beforeEach(() => {
  h.permissions = new Set(["company"]);
  h.asked = [];
  h.db = { support_chats: [], support_chat_messages: [] };
});

describe("the Website chat section of the Agents page", () => {
  it("shows each Expert's Answers, Hands off and Can see, each Fixed reply in full, and marks an unapproved one", () => {
    const dir = harnessDir((d) => editFile(d, "flags.md", (t) => t.replace(/(id: wants_person[\s\S]*?approved: )true/, "$1false")));
    const harness = ok(parseChatHarness(dir));
    expect(harness.unapproved).toEqual(["wants_person"]);
    const html = section(harness);
    const page = text(html);

    expect(harness.experts.length).toBe(5);
    for (const e of harness.experts) {
      expect(page).toContain(e.name);
      for (const line of [...e.answers, ...e.hands_off, ...canSee(e)]) expect(page, `${e.id}: ${line}`).toContain(line);
    }
    expect(page).toContain("the customer's own orders: number, progress, items, courier, tracking");
    expect(page).toContain("no customer data");

    for (const f of Object.values(harness.flags)) expect(page).toContain(f.reply);
    for (const l of Object.values(harness.lines)) expect(page).toContain(l.reply);
    expect(page).toContain(FIXED_REPLIES.order_check);

    const items = [...html.matchAll(/<li class="space-y-1\.5[^"]*">([\s\S]*?)<\/li>/g)].map((m) => text(m[1]));
    const marked = items.filter((i) => i.includes("Not approved yet"));
    expect(marked).toHaveLength(1);
    expect(marked[0]).toContain(harness.flags.wants_person.reply);
  });

  it("lists every Gate and Checker rule with its description, in pipeline order", () => {
    const harness = ok(parseChatHarness(CHAT_HARNESS_DIR));
    const page = text(section(harness));
    for (const r of GATE_RULES) expect(page).toContain(r.description(CHAT_AI_DEFAULTS));
    for (const r of CHECKER_RULES) expect(page).toContain(r.description);
    const order = ["1 · Gate", "2 · Router", "3 · Every Expert Rules every Expert follows", ...harness.experts.map((e) => `3 · Expert ${e.name}`), "4 · Composer", "5 · Checker", "Flags Fixed replies"].map((s) => page.indexOf(s));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("states the ceilings at their current values", () => {
    const harness = ok(parseChatHarness(CHAT_HARNESS_DIR));
    const page = text(
      renderToStaticMarkup(
        <WebsiteChat harness={harness} figures={[]} settings={{ values: { ...CHAT_AI_DEFAULTS, repliesPerChat: 13 }, read: true }} month={month} locale="en-US" />,
      ),
    );
    expect(page).toContain("At most 13 AI replies in one chat");
  });

  it("with a broken harness, lists the problems, says AI replies are off, and still renders", () => {
    const dir = harnessDir((d) => editFile(d, "flags.md", (t) => t.replace(/(id: privacy[\s\S]*?)\n {4}reply: [^\n]*/, "$1")));
    const harness = parseChatHarness(dir);
    expect(harness.ok).toBe(false);
    expect(harness.problems.length).toBeGreaterThan(0);
    const page = text(section(harness));
    expect(page).toContain("AI replies are off until these are fixed");
    for (const p of harness.problems) expect(page).toContain(p);
    expect(page).toContain("1 · Gate");
    expect(page).toContain("5 · Checker");
    expect(page).toContain(CHECKER_RULES[0].description);
  });

  it("shows this month's figures on each Expert and Flag", () => {
    const harness = ok(parseChatHarness(CHAT_HARNESS_DIR));
    const html = renderToStaticMarkup(
      <WebsiteChat
        harness={harness}
        figures={[
          { name: "orders", replies: 41, unhelpful: 0, wrong: 0, handoffs: { order_check: 3 }, discards: { link: 2 }, routerFlags: 0 },
          { name: "fixed:health", replies: 6, unhelpful: 0, wrong: 0, handoffs: {}, discards: {}, routerFlags: 0 },
        ]}
        settings={{ values: CHAT_AI_DEFAULTS, read: true }}
        month={month}
        locale="en-US"
      />,
    );
    const page = text(html);
    expect(page).toContain("Replies 41");
    expect(page).toContain("Handoffs 3");
    expect(page).toContain("Discarded 2");
    expect(page).toContain("Fixed reply sent 6 times this month");
  });
});

describe("same source: the page and the Expert's request read one file", () => {
  it("shows a changed guardrail sentence on the detail page and sends it in expertRequest().system", () => {
    const original = "You cannot change an order, its address or its delivery. Call hand_off for any change.";
    const changed = "You never change an order, an address or a delivery date (marker 7QX). Call hand_off for any change.";
    const dir = harnessDir((d) => editFile(d, "experts/orders.md", (t) => t.replace(original, changed)));
    const harness = ok(parseChatHarness(dir));
    const expert = harness.experts.find((e) => e.id === "orders")!;
    const html = renderToStaticMarkup(
      <ChatAgentDetail harness={harness} id="orders" source={readFileSync(join(dir, "experts/orders.md"), "utf8")} months={[{ month, figures: [] }]} locale="en-US" />,
    );
    const system = expertRequest(harness, expert, { knowledge: { text: "", sections: [] }, lookups: { tools: [], prompt: "" } }).system.map((b) => b.text).join("\n");
    expect(text(html)).toContain(changed);
    expect(system).toContain(changed);
    expect(text(html)).not.toContain(original);
    expect(system).not.toContain(original);
    expect(text(html)).toMatch(/To change this, edit company\/chat\/experts\/orders\.md ?\. The change is tested against this Expert's questions before it goes out\./);
  });
});

describe("the shared rules every Expert follows", () => {
  it("shows a changed shared.md sentence on every Expert's page and the shared page, and sends it in each expertRequest().system", () => {
    const original = "- You are an AI assistant, not a person. If asked, say so.";
    const changed = "- You are an AI assistant and never a person (marker S4R). If asked, say so.";
    const dir = harnessDir((d) => editFile(d, "shared.md", (t) => t.replace(original, changed)));
    const harness = ok(parseChatHarness(dir));
    const sharedSource = readFileSync(join(dir, "shared.md"), "utf8");
    const shown = (id: string) =>
      text(
        renderToStaticMarkup(
          <ChatAgentDetail
            harness={harness}
            id={id}
            source={readFileSync(join(dir, id === "shared" ? "shared.md" : `experts/${id}.md`), "utf8")}
            sharedSource={sharedSource}
            months={[{ month, figures: [] }]}
            locale="en-US"
          />,
        ),
      );
    for (const expert of harness.experts) {
      const page = shown(expert.id);
      const system = expertRequest(harness, expert, { knowledge: { text: "", sections: [] }, lookups: { tools: [], prompt: "" } }).system.map((b) => b.text).join("\n");
      for (const out of [page, system]) {
        expect(out, expert.id).toContain(changed.slice(2));
        expect(out, expert.id).not.toContain(original.slice(2));
      }
      expect(page).toMatch(/Rules every Expert follows company\/chat\/shared\.md[\s\S]*To change this, edit company\/chat\/shared\.md ?\./);
      expect(page.indexOf("Rules every Expert follows")).toBeLessThan(page.indexOf("Its own instructions"));
    }
    expect(shown("shared")).toContain(changed.slice(2));
  });

  it("has a card on the Agents page that links to the shared rules", () => {
    const html = section(ok(parseChatHarness(CHAT_HARNESS_DIR)));
    expect(html).toMatch(/href="[^"]*\/settings\/company\/agents\/chat\/shared"/);
    expect(text(html)).toContain("Rules every Expert follows");
  });
});

describe("Flags: sent and raised are counted apart", () => {
  it("counts a Router Flag as raised, and every Fixed reply as sent whoever sent it", () => {
    const figures = summariseExpertFigures(
      [{ ai_expert: "fixed:wants_person" }, { ai_expert: "fixed:privacy" }, { ai_expert: "fixed:health" }],
      [
        { handoff_expert: "fixed:wants_person", handoff_reason: "customer_asked", handoff_detail: "flag" },
        { handoff_expert: "account", handoff_reason: "privacy_request", handoff_detail: "expert" },
        { handoff_expert: "product", handoff_reason: "health_question", handoff_detail: "claims" },
      ],
    );
    const harness = ok(parseChatHarness(CHAT_HARNESS_DIR));
    const page = text(renderToStaticMarkup(<WebsiteChat harness={harness} figures={figures} settings={{ values: CHAT_AI_DEFAULTS, read: true }} month={month} locale="en-US" />));
    expect(page).toContain("Flags raised this month: 1");
    const flagLine = (meaning: string) => page.slice(page.indexOf(meaning)).match(/Fixed reply sent (\d+) times? this month/)?.[1];
    expect(flagLine(harness.flags.wants_person.meaning)).toBe("1");
    expect(flagLine(harness.flags.privacy.meaning)).toBe("1");
    expect(flagLine(harness.flags.health.meaning)).toBe("1");
    expect(flagLine(harness.flags.distress.meaning)).toBe("0");
    expect(page).toContain("an Expert can also send the privacy or language reply when it hands off, and the Checker sends the health reply");

    const router = text(renderToStaticMarkup(<ChatAgentDetail harness={harness} id="router" source="" months={[{ month, figures }]} locale="en-US" />));
    expect(router).toMatch(/Clarify line sent Flags raised Dec 2026 0 1/);
  });
});

describe("the Router's reach comes from code", () => {
  it("says the Router reads ROUTER_MAX_MESSAGES messages on the card and its page, with no number typed in", () => {
    const harness = ok(parseChatHarness(CHAT_HARNESS_DIR));
    const phrase = `Reads the last ${ROUTER_MAX_MESSAGES} messages of the chat`;
    expect(text(section(harness))).toContain(phrase);
    expect(text(renderToStaticMarkup(<ChatAgentDetail harness={harness} id="router" source="" months={[]} locale="en-US" />))).toContain(phrase);
    for (const file of ["website-chat.tsx", "chat-agent-detail.tsx"]) {
      expect(readFileSync(join(process.cwd(), "app/[lang]/settings/company/agents", file), "utf8")).not.toMatch(/last \d+ messages/);
    }
  });
});

describe("the Gate card says who gets the AI now", () => {
  const harness = () => ok(parseChatHarness(CHAT_HARNESS_DIR));
  const gateText = (values: typeof CHAT_AI_DEFAULTS) =>
    text(renderToStaticMarkup(<WebsiteChat harness={harness()} figures={[]} settings={{ values, read: true }} month={month} locale="en-US" />));

  it("says plainly when the switch is on and the share is 0, and shows the Test emails as a count only", () => {
    const page = gateText({ ...CHAT_AI_DEFAULTS, enabled: true, sharePercent: 0, testEmails: ["first.tester@example.test", "second@example.test"] });
    expect(page).toContain("AI replies are on, but the share is 0%: only Test emails get the AI.");
    expect(page).toContain("2 addresses are on the Test emails list");
    expect(page).not.toContain("example.test");
    expect(gateText({ ...CHAT_AI_DEFAULTS, enabled: true, sharePercent: 30 })).not.toContain("only Test emails get the AI.");
    expect(gateText({ ...CHAT_AI_DEFAULTS, enabled: false, sharePercent: 0 })).not.toContain("AI replies are on, but");
  });

  it("says when an unapproved Fixed reply limits the AI to Test emails", () => {
    const dir = harnessDir((d) => editFile(d, "flags.md", (t) => t.replace(/(id: wants_person[\s\S]*?approved: )true/, "$1false")));
    const page = text(section(ok(parseChatHarness(dir))));
    expect(page).toContain("A Fixed reply is not approved yet, so only Test emails get the AI.");
    expect(text(section(harness()))).not.toContain("A Fixed reply is not approved yet");
  });
});

describe("who can open it", () => {
  it.each([
    ["the Agents page", () => AgentsPage({ params: Promise.resolve({ lang: "en-US" }), searchParams: Promise.resolve({}) })],
    ["an Expert's page", () => ChatAgentPage({ params: Promise.resolve({ lang: "en-US", id: "orders" }) })],
  ])("refuses %s without the company permission", async (_, open) => {
    h.permissions = new Set(["orders", "customers"]);
    await expect(open()).rejects.toThrow("REDIRECT /settings?denied=company");
    expect(h.asked).toEqual(["company"]);
  });

  it("sends the Chat breadcrumb back to the section on the Agents page", async () => {
    expect(buildSettingsBreadcrumbs(chatAgentPath("orders"), NAV_GROUPS, "Orders and delivery")).toEqual([
      { label: "Admin Panel", href: "/settings" },
      { label: "Agents", href: "/settings/company/agents" },
      { label: "Chat", href: "/settings/company/agents/chat" },
      { label: "Orders and delivery" },
    ]);
    expect(permissionForHref(chatAgentPath("orders"))).toBe("company");
    await expect(ChatIndexPage({ params: Promise.resolve({ lang: "en-US" }) })).rejects.toThrow(/^REDIRECT \/en-sg\/settings\/company\/agents#website-chat-title$/);
  });

  it("answers an unknown id or a path with not found", async () => {
    await expect(ChatAgentPage({ params: Promise.resolve({ lang: "en-US", id: "nobody" }) })).rejects.toThrow("NOT_FOUND");
    await expect(ChatAgentPage({ params: Promise.resolve({ lang: "en-US", id: "../../agents/ceo" }) })).rejects.toThrow("NOT_FOUND");
  });
});

describe("the orders detail page shows no customer's details", () => {
  it("counts the month's replies and Handoffs without showing a name, email or order number from the chats", async () => {
    const now = new Date();
    const at = now.toISOString();
    const markers = ["Zephyrine Quillfeather", "zephyrine.q@example.test", "MP-20261203-4821", "+65 9123 4567"];
    h.db = {
      support_chats: [
        {
          id: "chat-1",
          name: markers[0],
          email: markers[1],
          preview: `Where is ${markers[2]}?`,
          handler: "team",
          handoff_expert: "orders",
          handoff_reason: "order_check",
          handoff_detail: "orders_empty",
          handoff_summary: `${markers[0]} (${markers[1]}, ${markers[3]}) asks about ${markers[2]}`,
          ai_intent: `Find ${markers[2]}`,
          handed_off_at: at,
        },
      ],
      support_chat_messages: [
        { id: 1, chat_id: "chat-1", sender: "customer", body: `Hi, I'm ${markers[0]}, where is ${markers[2]}?`, ai_expert: null, created_at: at },
        { id: 2, chat_id: "chat-1", sender: "ai", body: `${markers[0]}, your order ${markers[2]} is on its way.`, ai_expert: "orders", created_at: at },
        { id: 3, chat_id: "chat-1", sender: "ai", body: `Tracking for ${markers[2]} is below.`, ai_expert: "orders", created_at: at },
      ],
    };
    const page = (await ChatAgentPage({ params: Promise.resolve({ lang: "en-US", id: "orders" }) })) as ReactElement;
    const html = renderToStaticMarkup(page);
    for (const m of markers) expect(html, m).not.toContain(m);
    const shown = text(html);
    expect(shown).toContain("Orders and delivery");
    const thisMonth = previousMonths(singaporeMonth(now), 1)[0];
    expect(thisMonth).toBe(singaporeMonth(now));
    expect(shown).toMatch(/Replies Handoffs Discarded \S+ \d{4} 2 1 0/);
    expect(shown).toMatch(/Handoffs by reason, \S+ \d{4} \S[^]*? 1 Checker discards/);
  });
});

describe("the Composer (slice 16)", () => {
  const harness = () => ok(parseChatHarness(CHAT_HARNESS_DIR));
  const twoPart = summariseExpertFigures(
    [
      { ai_expert: "orders+product", ai_note: null },
      { ai_expert: "orders+product", ai_note: "composer_fallback" },
      { ai_expert: "product+returns", ai_note: null },
      { ai_expert: "fittings+product", ai_note: null },
      { ai_expert: "product", ai_note: null },
    ],
    [],
  );

  it("has a real card: what it does, that it sees only the two checked answers, the no-new-facts rule, this month's two-part replies and the share sent as the two answers", () => {
    const html = renderToStaticMarkup(<WebsiteChat harness={harness()} figures={twoPart} settings={{ values: CHAT_AI_DEFAULTS, read: true }} month={month} locale="en-US" />);
    const page = text(html);
    const card = page.slice(page.indexOf("4 · Composer"), page.indexOf("5 · Checker"));
    expect(card).not.toContain("Not built yet");
    expect(card).toContain("Merges a two-part answer");
    expect(card).toContain("The Composer sees only those two checked answers and the customer's message");
    expect(card).toContain("It may use only the two answers' words and a few joining words, and drop no negation: any other word and the Checker sends the two answers as they are.");
    expect(card).toMatch(/Two-part replies 4 Sent as the two answers 25%/);
    expect(card).toContain(`Model: ${harness().composer.model}`);
    expect(html).toContain(`href="${withLocaleHref(chatAgentPath("composer"))}"`);
  });

  it("shows a dash, not 0%, when there was no two-part reply this month, and says when the figures could not be read", () => {
    const none = text(renderToStaticMarkup(<WebsiteChat harness={harness()} figures={[]} settings={{ values: CHAT_AI_DEFAULTS, read: true }} month={month} locale="en-US" />));
    expect(none.slice(none.indexOf("4 · Composer"), none.indexOf("5 · Checker"))).toMatch(/Two-part replies 0 Sent as the two answers –/);
    const unread = text(renderToStaticMarkup(<WebsiteChat harness={harness()} figures={null} settings={{ values: CHAT_AI_DEFAULTS, read: true }} month={month} locale="en-US" />));
    expect(unread.slice(unread.indexOf("4 · Composer"), unread.indexOf("5 · Checker"))).toContain("This month's figures could not be read.");
  });

  it("lists the no_new_facts rule among the Checker's rules", () => {
    const page = text(renderToStaticMarkup(<WebsiteChat harness={harness()} figures={[]} settings={{ values: CHAT_AI_DEFAULTS, read: true }} month={month} locale="en-US" />));
    const checker = page.slice(page.indexOf("5 · Checker"));
    expect(checker).toContain("No new facts.");
    expect(checker).toContain(CHECKER_RULES.find((r) => r.id === "no_new_facts")!.description);
  });

  it("has a detail page showing company/chat/composer.md, the same text the Composer is sent, with its figures by month", async () => {
    const original = "- Add no fact, promise or advice.";
    const changed = "- Never add a fact, a promise or advice (marker C9Z).";
    const dir = harnessDir((d) => editFile(d, "composer.md", (t) => t.replace(original, changed)));
    const edited = ok(parseChatHarness(dir));
    const source = readFileSync(join(dir, "composer.md"), "utf8");
    const page = text(renderToStaticMarkup(<ChatAgentDetail harness={edited} id="composer" source={source} months={[{ month, figures: twoPart }]} locale="en-US" />));
    expect(page).toContain(changed.slice(2));
    expect(edited.composer.system).toContain(changed);
    expect(page).not.toContain(original.slice(2));
    expect(edited.composer.system).not.toContain(original);
    expect(page).toMatch(/To change this, edit company\/chat\/composer\.md ?\. The reply format from company\/chat\/shared\.md follows it/);
    expect(page).toContain("It sees only those two answers and the customer's message");
    expect(page).toMatch(/Two-part replies Sent as the two answers Dec 2026 4 1/);
    expect(page).not.toContain("Marked replies");

    const real = (await ChatAgentPage({ params: Promise.resolve({ lang: "en-US", id: "composer" }) })) as ReactElement;
    const shown = text(renderToStaticMarkup(real));
    expect(shown).toContain("Composer");
    expect(shown).toContain("Merge the two answers into one reply for the customer");
  });
});

describe("marked replies on an Expert's page (slice 15)", () => {
  it("shows this month's unhelpful and wrong marks from the figures, a two-part reply under both Experts, and no reply text", async () => {
    const at = new Date().toISOString();
    const secret = "Zephyrine, the filling must never be washed (marker W8K).";
    h.db = {
      support_chats: [],
      support_chat_messages: [
        { id: 1, chat_id: "c1", sender: "ai", body: secret, ai_expert: "product", ai_model: "claude-opus-5-5", ai_customer_mark: "unhelpful", ai_staff_mark: null, ai_note: null, created_at: at },
        { id: 2, chat_id: "c2", sender: "ai", body: secret, ai_expert: "orders+product", ai_model: "claude-opus-5-5", ai_customer_mark: "unhelpful", ai_staff_mark: "wrong", ai_note: null, created_at: at },
        { id: 3, chat_id: "c3", sender: "ai", body: secret, ai_expert: "orders", ai_model: "claude-opus-5-5", ai_customer_mark: null, ai_staff_mark: null, ai_note: null, created_at: at },
      ],
    };
    const of = async (id: string) => text(renderToStaticMarkup((await ChatAgentPage({ params: Promise.resolve({ lang: "en-US", id }) })) as ReactElement));
    const product = await of("product");
    const orders = await of("orders");
    expect(product).not.toContain("cannot mark");
    expect(product).toMatch(/Marked replies, \S+ \d{4} Marked unhelpful by the customer 2 Marked wrong by the team 1/);
    expect(orders).toMatch(/Marked replies, \S+ \d{4} Marked unhelpful by the customer 1 Marked wrong by the team 1/);
    for (const page of [product, orders]) expect(page).not.toContain("marker W8K");
  });
});

describe("Chat topic and Flag figures (slice 17)", () => {
  const harness = () => ok(parseChatHarness(CHAT_HARNESS_DIR));
  const row = (month: string, kind: string, key: string, messages: number, chats: number) => ({ month, kind, key, messages, chats, updated_at: "2026-12-15T00:00:00Z" });
  const markers = ["Zephyrine Quillfeather", "zephyrine.q@example.test", "MP-20261203-4821", "Do you sell lavender sprays (marker T5V)?"];
  const seed = () => {
    const at = new Date().toISOString();
    const thisMonth = `${singaporeMonth(new Date())}-01`;
    const lastMonth = `${previousMonths(singaporeMonth(new Date()), 2)[1]}-01`;
    h.db = {
      support_chats: [{ id: "chat-1", name: markers[0], email: markers[1], preview: markers[2], handled_off_at: null }],
      support_chat_messages: [
        { id: 1, chat_id: "chat-1", sender: "customer", body: `${markers[0]} asks about ${markers[2]}`, topics: ["other"], generic_question: markers[3], created_at: at },
        { id: 2, chat_id: "chat-1", sender: "ai", body: `Hi ${markers[0]}`, ai_expert: "orders", created_at: at },
      ],
      support_chat_topic_months: [
        row(thisMonth, "topic", "delivery", 12, 9),
        row(thisMonth, "topic", "prices", 6, 6),
        row(thisMonth, "topic", "sizing_and_fit", 5, 4),
        row(thisMonth, "topic", "care", 3, 3),
        row(thisMonth, "topic", "other", 2, 2),
        row(thisMonth, "topic", "gifts_and_family", 1, 1),
        row(thisMonth, "topic", "pillow_sprays", 1, 1),
        row(thisMonth, "flag", "health", 3, 3),
        row(thisMonth, "flag", "privacy", 1, 1),
        row(thisMonth, "total", "customer_messages", 61, 30),
        row(thisMonth, "total", "tagged", 24, 20),
        row(lastMonth, "topic", "booking", 7, 7),
        row(lastMonth, "topic", "delivery", 4, 4),
        row(lastMonth, "total", "customer_messages", 40, 22),
        row(lastMonth, "total", "tagged", 11, 10),
      ],
    };
    return { thisMonth, lastMonth };
  };

  const routerPage = async (month?: string | string[]) =>
    renderToStaticMarkup(
      (await ChatAgentPage({ params: Promise.resolve({ lang: "en-US", id: "router" }), searchParams: Promise.resolve(month === undefined ? {} : { month }) })) as ReactElement,
    );
  const topicsOf = (html: string) => {
    const page = text(html);
    return page.slice(page.indexOf("Topics Customer messages the Router tagged"));
  };
  const shownRow = (label: string, messages: number, chats: number, share: string) =>
    `${label} ${messages} ${messages === 1 ? "message" : "messages"} ${chats} ${chats === 1 ? "chat" : "chats"} ${share} of tagged messages`;

  it("shows the newest month by default: coverage once, the top six topics, the rest folded, a retired id as retired, and no chat text", async () => {
    const { thisMonth, lastMonth } = seed();
    const html = await routerPage();
    for (const m of markers) expect(html, m).not.toContain(m);
    const topics = topicsOf(html);
    expect(topics).toContain("Tagged 24 of 61 customer messages. Chats handled by the team, and messages after a Handoff, are not counted.");
    expect(topics.split("Tagged 24 of 61").length).toBe(2);
    expect(topics).not.toContain("Tagged 11 of 40");
    for (const r of [
      shownRow("Delivery", 12, 9, "50%"),
      shownRow("Prices", 6, 6, "25%"),
      shownRow("Sizing and fit", 5, 4, "21%"),
      shownRow("Care", 3, 3, "13%"),
      shownRow("Other", 2, 2, "8%"),
      shownRow("Gifts and family", 1, 1, "4%"),
      shownRow("pillow_sprays (retired)", 1, 1, "4%"),
    ]) expect(topics, r).toContain(r);
    expect(topics).not.toContain(shownRow("Booking", 7, 7, "64%"));
    const fold = topics.indexOf("Show all 7 topics");
    expect(fold).toBeGreaterThan(topics.indexOf(shownRow("Gifts and family", 1, 1, "4%")));
    expect(topics.indexOf(shownRow("pillow_sprays (retired)", 1, 1, "4%"))).toBeGreaterThan(fold);
    expect(html).toMatch(/<details class="group\/all"><summary[^>]*><svg[^>]*>.*?<\/svg><span[^>]*>Show all 7 topics/);
    expect(topics).toContain("Covers delivery timelines and fees, self-collection, overseas shipping.");
    expect(topics).toContain("pillow_sprays (retired) 1 message 1 chat 4% of tagged messages No longer a Chat topic");
    const links = [...html.matchAll(/<a([^>]*)>(\w+ \d{4})<\/a>/g)].map((m) => [m[2], /aria-current="true"/.test(m[1]), /href="([^"]*)"/.exec(m[1])![1].replaceAll("&amp;", "&")]);
    expect(links).toEqual([
      [expect.any(String), true, withLocaleHref(`${chatAgentPath("router")}?month=${thisMonth.slice(0, 7)}#topics`)],
      [expect.any(String), false, withLocaleHref(`${chatAgentPath("router")}?month=${lastMonth.slice(0, 7)}#topics`)],
    ]);
    expect(html).toContain('id="topics"');
  });

  it("puts the Flags on one line, leaving out zeros, with the hint that a flagged message has no topic", async () => {
    const { lastMonth } = seed();
    const topics = topicsOf(await routerPage());
    expect(topics).toContain("Flags: Privacy 1 · Health 3 Fixed replies sent. A flagged message has no topic.");
    expect(topics).not.toMatch(/Distress|Language \d|Wants person \d/);
    expect(topicsOf(await routerPage(lastMonth.slice(0, 7)))).toContain("No Flags this month");
  });

  it("shows only the chosen month's rows with ?month=, and the newest month for a missing, unknown or malformed one", async () => {
    const { lastMonth } = seed();
    const last = topicsOf(await routerPage(lastMonth.slice(0, 7)));
    expect(last).toContain("Tagged 11 of 40 customer messages.");
    expect(last).not.toContain("Tagged 24 of 61");
    expect(last).toContain(shownRow("Booking", 7, 7, "64%"));
    expect(last).toContain(shownRow("Delivery", 4, 4, "36%"));
    expect(last).not.toContain(shownRow("Delivery", 12, 9, "50%"));
    expect(last).not.toContain("Show all");
    for (const bad of ["2020-01", "december", "2026-13", ["nope", lastMonth.slice(0, 7)], [lastMonth.slice(0, 7), "x"]]) {
      const topics = topicsOf(await routerPage(bad));
      expect(topics, String(bad)).toContain("Tagged 24 of 61");
      expect(topics, String(bad)).not.toContain("Tagged 11 of 40");
    }
  });

  it("keeps what each topic covers behind one fold at the end", async () => {
    seed();
    const html = await routerPage();
    const topics = topicsOf(html);
    const defs = topics.indexOf("What each topic covers");
    expect(defs).toBeGreaterThan(topics.indexOf("Flags:"));
    for (const t of CHAT_TOPICS) expect(topics.slice(defs)).toContain(`${t.label}: ${t.asks}`);
    expect(html).toMatch(/<details[^>]*><summary[^>]*>(<svg[\s\S]*?<\/svg>)?What each topic covers<\/summary>/);
  });

  it("puts this month's five largest topics with their share of tagged messages on the Router card", async () => {
    const { thisMonth } = seed();
    const months = groupTopicMonths(h.db.support_chat_topic_months as TopicMonthRow[]);
    const page = text(renderToStaticMarkup(<WebsiteChat harness={harness()} figures={[]} settings={{ values: CHAT_AI_DEFAULTS, read: true }} month={thisMonth.slice(0, 7)} locale="en-US" topicMonths={months} />));
    const card = page.slice(page.indexOf("2 · Router"), page.indexOf("3 · Every Expert"));
    expect(card).toContain("Asked about this month Delivery 50% Prices 25% Sizing and fit 21% Care 13% Other 8% Share of 24 tagged messages.");
    expect(card).not.toContain("Gifts and family");
    expect(card).not.toContain("retired");
  });

  it("says so on the card when the figures could not be read or there are none this month", () => {
    const of = (topicMonths: Parameters<typeof WebsiteChat>[0]["topicMonths"]) => {
      const page = text(renderToStaticMarkup(<WebsiteChat harness={harness()} figures={[]} settings={{ values: CHAT_AI_DEFAULTS, read: true }} month={month} locale="en-US" topicMonths={topicMonths} />));
      return page.slice(page.indexOf("2 · Router"), page.indexOf("3 · Every Expert"));
    };
    expect(of(null)).toContain("This month's topics could not be read.");
    expect(of([])).toContain("No tagged messages yet this month.");
  });

  it("shows the Agents page's Router card from the stored months", async () => {
    seed();
    const html = renderToStaticMarkup((await AgentsPage({ params: Promise.resolve({ lang: "en-US" }), searchParams: Promise.resolve({}) })) as ReactElement);
    for (const m of markers) expect(html, m).not.toContain(m);
    expect(text(html)).toContain("Asked about this month Delivery 50%");
  });
});

describe("Themes (slice 18)", () => {
  const question = "Do you sell lavender pillow sprays (marker T6W)?";
  const seed = () => {
    const at = new Date().toISOString();
    const lastMonth = `${previousMonths(singaporeMonth(new Date()), 2)[1]}-01`;
    h.db = {
      support_chats: [{ id: "chat-9", name: "Zephyrine Quillfeather", email: "zephyrine.q@example.test" }],
      support_chat_messages: [{ id: 1, chat_id: "chat-9", sender: "customer", body: question, topics: ["other"], generic_question: question, created_at: at }],
      support_chat_topic_months: [
        { month: `${singaporeMonth(new Date())}-01`, kind: "total", key: "customer_messages", messages: 5, chats: 5, updated_at: at },
        { month: `${singaporeMonth(new Date())}-01`, kind: "total", key: "tagged", messages: 2, chats: 2, updated_at: at },
      ],
      support_chat_theme_months: [
        {
          month: lastMonth,
          questions: 37,
          customers: 21,
          sampled: false,
          themes: [{ name: "Pillow sprays", description: "Whether the shop sells a spray for pillows.", customers: 7, questions: 9 }],
          grouped_at: at,
        },
      ],
    };
  };
  const page = async (id: string) => renderToStaticMarkup((await ChatAgentPage({ params: Promise.resolve({ lang: "en-US", id }) })) as ReactElement);

  it("follows the selected month: last month's Themes with ?month=, and one line for a month with no row", async () => {
    seed();
    const lastMonth = previousMonths(singaporeMonth(new Date()), 2)[1];
    const html = renderToStaticMarkup(
      (await ChatAgentPage({ params: Promise.resolve({ lang: "en-US", id: "router" }), searchParams: Promise.resolve({ month: lastMonth }) })) as ReactElement,
    );
    for (const m of [question, "marker T6W", "Zephyrine", "zephyrine.q@example.test", "chat-9"]) expect(html, m).not.toContain(m);
    const topics = text(html).slice(text(html).indexOf("Topics Customer messages the Router tagged"));
    expect(topics).toContain("Other questions, grouped");
    expect(topics).toContain("Pillow sprays 7 customers Whether the shop sells a spray for pillows.");
    expect(topics).toContain("37 questions from 21 customers; themes asked by fewer than 5 customers are not shown.");
    expect(html).toContain(`href="${withLocaleHref(chatAgentPath("themes"))}"`);
    expect(html).toContain('data-slot="button"');
    const current = text(await page("router"));
    expect(current).toContain(`${fmtMonth(singaporeMonth(new Date()))} is not grouped.`);
    expect(current).not.toContain("Pillow sprays 7 customers");
  });

  it("has a detail page beside the Router showing company/chat/themes.md and its model", async () => {
    seed();
    const shown = text(await page("themes"));
    expect(shown).toContain("Themes");
    expect(shown).toContain("Group questions that ask the same thing.");
    expect(shown).toContain("Model: claude-opus-5-5.");
    expect(shown).toMatch(/To change this, edit company\/chat\/themes\.md ?\. AI replies do not read this file/);
    expect(shown).toContain("Pillow sprays 7 customers");
    expect(shown).not.toContain("By month");
  });

  it("keeps themes.md out of the harness, so a broken one leaves AI replies on", () => {
    const dir = harnessDir((d) => writeFileSync(join(d, "themes.md"), "not frontmatter at all ---"));
    expect(parseChatHarness(dir).ok).toBe(true);
  });
});
