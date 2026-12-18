import { readFileSync } from "node:fs";
import { join } from "node:path";
import matter from "gray-matter";
import { z } from "zod";
import { isAiModelId, type AiModelId } from "@/lib/ai/models";
import type { HandoffReason } from "./chat";
import { HANDOFF_REASON_LABEL } from "./chat-notices";
import { FIXED_LINE_IDS, FLAG_PRIORITY, type FixedLineId, type FlagId } from "./chat-fixed-replies";

export const CHAT_HARNESS_DIR = join(process.cwd(), "company", "chat");

export const GENERAL_EXPERT_ID = "general";

const text = z.string().trim().min(1);

const RouterFile = z.object({
  model: z.string(),
  experts: z
    .array(z.object({ id: z.string().regex(/^[a-z][a-z0-9_]*$/), answers: text }).strict())
    .min(1),
});

const FlagEntry = z
  .object({ id: z.string(), when: text, reason: z.string(), head: text, meaning: text, reply: text, approved: z.boolean() })
  .strict();

const LineEntry = z.object({ id: z.string(), meaning: text, reply: text, approved: z.boolean() }).strict();

const FlagsFile = z.object({ flags: z.array(FlagEntry), lines: z.array(LineEntry) });

export type ChatExpertEntry = { id: string; answers: string };
export type ChatFlag = { id: FlagId; when: string; reason: HandoffReason; head: string; meaning: string; reply: string; approved: boolean };
export type ChatFixedLine = { id: FixedLineId; meaning: string; reply: string; approved: boolean };

export type ChatHarness =
  | {
      ok: true;
      router: { model: AiModelId; body: string; experts: ChatExpertEntry[] };
      flags: Record<FlagId, ChatFlag>;
      lines: Record<FixedLineId, ChatFixedLine>;
      unapproved: string[];
      problems: [];
    }
  | { ok: false; problems: string[] };

function readFile(dir: string, name: string, problems: string[]): string | null {
  try {
    return readFileSync(join(dir, name), "utf8");
  } catch {
    problems.push(`company/chat/${name} is missing`);
    return null;
  }
}

function zodProblems(file: string, error: z.ZodError): string[] {
  return error.issues.map((i) => `company/chat/${file}: ${i.path.join(".") || "(top)"} ${i.message}`);
}

function byId<T extends { id: string }, Id extends string>(file: string, kind: string, entries: T[], ids: readonly Id[], problems: string[]) {
  const out = {} as Record<Id, T & { id: Id }>;
  const seen = new Set<string>();
  for (const e of entries) {
    if (seen.has(e.id)) problems.push(`company/chat/${file}: ${kind} "${e.id}" appears twice`);
    seen.add(e.id);
    if (!(ids as readonly string[]).includes(e.id)) problems.push(`company/chat/${file}: unknown ${kind} "${e.id}"`);
    else out[e.id as Id] = e as T & { id: Id };
  }
  for (const id of ids) if (!seen.has(id)) problems.push(`company/chat/${file}: ${kind} "${id}" is missing`);
  return out;
}

export function parseChatHarness(dir: string): ChatHarness {
  const problems: string[] = [];
  const routerText = readFile(dir, "router.md", problems);
  const flagsText = readFile(dir, "flags.md", problems);
  if (routerText === null || flagsText === null) return { ok: false, problems };

  const routerMatter = matter(routerText);
  const router = RouterFile.safeParse(routerMatter.data);
  const flagsFile = FlagsFile.safeParse(matter(flagsText).data);
  if (!router.success) problems.push(...zodProblems("router.md", router.error));
  if (!flagsFile.success) problems.push(...zodProblems("flags.md", flagsFile.error));
  if (!router.success || !flagsFile.success) return { ok: false, problems };

  const model = router.data.model;
  if (!isAiModelId(model)) problems.push(`company/chat/router.md: model "${model}" is not in AI_MODELS`);
  const body = routerMatter.content.trim();
  if (!body) problems.push("company/chat/router.md has no instructions");
  const expertIds = router.data.experts.map((e) => e.id);
  if (new Set(expertIds).size !== expertIds.length) problems.push("company/chat/router.md: an Expert id appears twice");
  if (!expertIds.includes(GENERAL_EXPERT_ID)) problems.push(`company/chat/router.md: the "${GENERAL_EXPERT_ID}" Expert is missing`);

  const flags = byId("flags.md", "Flag", flagsFile.data.flags, FLAG_PRIORITY, problems);
  const lines = byId("flags.md", "Fixed line", flagsFile.data.lines, FIXED_LINE_IDS, problems);
  for (const f of flagsFile.data.flags) {
    if (!Object.hasOwn(HANDOFF_REASON_LABEL, f.reason)) problems.push(`company/chat/flags.md: Flag "${f.id}" has unknown reason "${f.reason}"`);
  }
  if (problems.length > 0 || !isAiModelId(model)) return { ok: false, problems };

  const unapproved = [...flagsFile.data.flags, ...flagsFile.data.lines].filter((e) => !e.approved).map((e) => e.id);
  return {
    ok: true,
    router: { model, body, experts: router.data.experts },
    flags: flags as Record<FlagId, ChatFlag>,
    lines,
    unapproved,
    problems: [],
  };
}

const cache = new Map<string, ChatHarness>();

export function readChatHarness(dir: string = CHAT_HARNESS_DIR): ChatHarness {
  let harness = cache.get(dir);
  if (!harness) {
    harness = parseChatHarness(dir);
    cache.set(dir, harness);
    if (!harness.ok) console.error("[support/chat-experts] AI replies are off, company/chat is broken:", harness.problems.join("; "));
  }
  return harness;
}

export type HarnessState = "ok" | "unapproved" | "broken";

export function harnessState(harness: ChatHarness): HarnessState {
  if (!harness.ok) return "broken";
  return harness.unapproved.length > 0 ? "unapproved" : "ok";
}
