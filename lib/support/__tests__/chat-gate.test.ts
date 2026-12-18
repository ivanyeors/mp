import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CHAT_AI_DEFAULTS } from "@/lib/ai/chat-settings";
import { CHECKER_RULES } from "@/lib/support/chat-checker";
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

  it("lists every gate the reply job hands off on", () => {
    const job = source("chat-ai.ts");
    const caps = [...job.matchAll(/handOff\(job, "cap_reached", "([a-z_]+)"\)/g)].map((m) => m[1]);
    expect(caps.length).toBeGreaterThanOrEqual(4);
    const listed: string[] = GATE_RULES.map((r) => r.id);
    expect(caps.filter((id) => !listed.includes(id))).toEqual([]);
    expect(job).toMatch(/handOff\(job, "switched_off"/);
    expect(listed).toContain("switched_off");
    expect(listed).toEqual(expect.arrayContaining(["handler", "masking", "lookup_proof"]));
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
  });
});
