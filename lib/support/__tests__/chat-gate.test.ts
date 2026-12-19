import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CHAT_AI_DEFAULTS } from "@/lib/ai/chat-settings";
import { CHECKER_RULES } from "@/lib/support/chat-checker";
import { startDecision } from "@/lib/support/chat-ai-rollout";
import { GATE_RULES } from "@/lib/support/chat-gate";

const source = (file: string) => readFileSync(join(process.cwd(), "lib/support", file), "utf8");

describe("no silent rule: every Gate and Checker rule in code says what it does", () => {
  it("gives every Gate rule a title and a plain-words description", () => {
    expect(GATE_RULES.length).toBeGreaterThan(0);
    for (const r of GATE_RULES) {
      expect(r.title.trim(), r.id).not.toBe("");
      expect(r.description(CHAT_AI_DEFAULTS).trim().length, r.id).toBeGreaterThan(20);
    }
  });

  it("gives every Checker rule a plain-words description", () => {
    for (const r of CHECKER_RULES) expect(r.description.trim().length, r.id).toBeGreaterThan(20);
  });

  it("lists every rule the Checker can return", () => {
    const returned = [...source("chat-checker.ts").matchAll(/rule:\s*"([a-z_]+)"/g)].map((m) => m[1]);
    expect(returned.length).toBeGreaterThan(5);
    const listed: string[] = CHECKER_RULES.map((r) => r.id);
    expect(returned.filter((id) => !listed.includes(id))).toEqual([]);
    expect(listed.filter((id) => !returned.includes(id))).toEqual([]);
  });

  it("ties every gate in the reply job, before the Router call, to a listed rule", () => {
    const job = source("chat-ai.ts");
    const body = job.slice(job.indexOf("async function answer("));
    const gates = body.slice(0, body.indexOf("routeTurn("));
    const returns = gates.split("\n").filter((line) => /\breturn\b/.test(line));
    const listed: string[] = GATE_RULES.map((r) => r.id);
    const unlisted = returns.filter((line) => !/return \{ kind: "not_claimed" \}/.test(line) && !/return gate\(job, "[a-z_]+"/.test(line));
    expect(unlisted).toEqual([]);
    const ids = returns.flatMap((line) => [...line.matchAll(/return gate\(job, "([a-z_]+)"/g)].map((m) => m[1]));
    expect(ids).toEqual(["switched_off", "replies_per_chat", "chat_full", "attempts_per_day", "attempts_per_email", "not_configured", "harness"]);
    expect(ids.filter((id) => !listed.includes(id))).toEqual([]);
    expect(listed).toEqual(expect.arrayContaining(["handler", "masking", "lookup_proof"]));
  });

  it("ties every rollout decision at the start of a chat to a listed rule", () => {
    const rollout = source("chat-ai-rollout.ts");
    const named = [...rollout.matchAll(/(?:team\(|rule: )"([a-z_]+)"/g)].map((m) => m[1]);
    const listed: string[] = GATE_RULES.map((r) => r.id);
    expect(new Set(named)).toEqual(new Set(["switched_off", "not_configured", "recent_team_chat", "harness", "test_emails", "unapproved", "share"]));
    expect(named.filter((id) => !listed.includes(id))).toEqual([]);
    const seen = new Set<string>();
    for (const enabled of [true, false])
      for (const claudeConfigured of [true, false])
        for (const recentTeamChat of [true, false])
          for (const harness of ["ok", "unapproved", "broken"] as const)
            for (const testEmails of [[], ["t@example.test"]])
              seen.add(
                startDecision({ ...CHAT_AI_DEFAULTS, enabled, testEmails, sharePercent: 50 }, { chatId: "c1", email: "t@example.test", claudeConfigured, recentTeamChat, harness }).rule,
              );
    expect([...seen].filter((id) => !listed.includes(id))).toEqual([]);
    expect(seen.size).toBe(7);
  });

  it("says the claims rule's two outcomes: the health reply, or the Expert's own Handoff", () => {
    const claims = CHECKER_RULES.find((r) => r.id === "claims")!.description;
    expect(claims).toContain("with the health Fixed reply");
    expect(claims).toContain("when the Expert was already handing the chat off, with the Expert's reason and no reply");
  });

  it("states the three ceilings with their current values and the switch's state", () => {
    const settings = { ...CHAT_AI_DEFAULTS, enabled: true, repliesPerChat: 7, attemptsPerDay: 1234, attemptsPerEmailPerDay: 33 };
    const text = (id: string) => GATE_RULES.find((r) => r.id === id)!.description(settings);
    expect(text("replies_per_chat")).toContain("At most 7 AI replies");
    expect(text("attempts_per_day")).toContain("At most 1,234 AI replies");
    expect(text("attempts_per_email")).toContain("At most 33 AI replies");
    expect(text("switched_off")).toContain("AI replies are on");
    expect(GATE_RULES.find((r) => r.id === "switched_off")!.description(CHAT_AI_DEFAULTS)).toContain("AI replies are off");
    expect(text("lookup_proof")).toContain("last 24 hours");
    expect(text("share")).toBe("0% of new chats get AI replies, so only Test emails get them.");
    expect(GATE_RULES.find((r) => r.id === "share")!.description({ ...settings, sharePercent: 25 })).toContain("25% of new chats get AI replies");
    const testers = { ...settings, testEmails: ["first.tester@example.test", "second@example.test"] };
    const emails = GATE_RULES.find((r) => r.id === "test_emails")!.description(testers);
    expect(emails).toContain("2 addresses are on the Test emails list");
    expect(emails).not.toContain("example.test");
    expect(emails).not.toContain("always");
    expect(emails).toContain("unless the switch, Claude's setup, a recent Team reply or a broken file sends them to the team");
    expect(text("recent_team_chat")).toContain("If the team replied to a chat from the same email in the last 7 days");
    expect(text("recent_team_chat")).toContain("A chat nobody on the team answered does not count.");
  });
});
