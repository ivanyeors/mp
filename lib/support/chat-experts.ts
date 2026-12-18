import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import matter from "gray-matter";
import { z } from "zod";
import { isAiModelId, type AiModelId } from "@/lib/ai/models";
import type { HandoffReason } from "./chat";
import { HANDOFF_REASON_LABEL } from "./chat-notices";
import { FIXED_LINE_IDS, FLAG_PRIORITY, type FixedLineId, type FlagId } from "./chat-fixed-replies";
import { CHAT_KNOWLEDGE_SECTION_IDS, type ChatKnowledgeSectionId } from "./chat-knowledge";
import { LOOKUP_NAMES, type LookupName } from "./chat-lookups";

export const CHAT_HARNESS_DIR = join(process.cwd(), "company", "chat");

export const EXPERT_STATUSES = ["Live", "Paused"] as const;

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

const SharedFile = z.object({ answer_this: text, first_two_only: text, uncovered: text }).strict();

const ComposerFile = z.object({ model: z.string() }).strict();

export const REPLY_FORMAT_LEAD = "Reply format:";

export function replyFormatOf(sharedBody: string): string | null {
  return sharedBody.split(/\n\s*\n/).find((p) => p.trim().startsWith(REPLY_FORMAT_LEAD))?.trim() ?? null;
}

const ExpertFile = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9_]*$/),
    name: text,
    status: z.enum(EXPERT_STATUSES),
    answers: z.array(text).min(1),
    hands_off: z.array(text).min(1),
    knowledge: z.array(z.string()).min(1),
    lookups: z.array(z.string()),
  })
  .strict();

export type ChatExpertEntry = { id: string; answers: string };

export type ChatExpert = {
  id: string;
  name: string;
  status: (typeof EXPERT_STATUSES)[number];
  answers: string[];
  hands_off: string[];
  knowledge: ChatKnowledgeSectionId[];
  lookups: LookupName[];
  body: string;
};

export type ChatShared = { body: string; answerThis: string; firstTwoOnly: string; uncovered: string };
export type ChatFlag = { id: FlagId; when: string; reason: HandoffReason; head: string; meaning: string; reply: string; approved: boolean };
export type ChatFixedLine = { id: FixedLineId; meaning: string; reply: string; approved: boolean };

export type ChatHarness =
  | {
      ok: true;
      router: { model: AiModelId; body: string; experts: ChatExpertEntry[] };
      composer: { model: AiModelId; system: string };
      shared: ChatShared;
      experts: ChatExpert[];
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

const isKnowledgeId = (id: string): id is ChatKnowledgeSectionId => (CHAT_KNOWLEDGE_SECTION_IDS as readonly string[]).includes(id);
const isLookupName = (name: string): name is LookupName => (LOOKUP_NAMES as readonly string[]).includes(name);

function expertFiles(dir: string, problems: string[]): string[] {
  try {
    return readdirSync(join(dir, "experts"))
      .filter((name) => name.endsWith(".md"))
      .sort();
  } catch {
    problems.push("company/chat/experts is missing");
    return [];
  }
}

function parseExperts(dir: string, problems: string[]): ChatExpert[] {
  const experts: ChatExpert[] = [];
  for (const name of expertFiles(dir, problems)) {
    const file = `experts/${name}`;
    const source = readFile(dir, file, problems);
    if (source === null) continue;
    const parsed = matter(source);
    const front = ExpertFile.safeParse(parsed.data);
    if (!front.success) {
      problems.push(...zodProblems(file, front.error));
      continue;
    }
    const e = front.data;
    const body = parsed.content.trim();
    if (`${e.id}.md` !== name) problems.push(`company/chat/${file}: id "${e.id}" does not match the file name`);
    if (!body) problems.push(`company/chat/${file} has no instructions`);
    for (const k of e.knowledge) if (!isKnowledgeId(k)) problems.push(`company/chat/${file}: unknown knowledge section "${k}"`);
    for (const l of e.lookups) if (!isLookupName(l)) problems.push(`company/chat/${file}: unknown lookup "${l}"`);
    experts.push({ ...e, knowledge: e.knowledge.filter(isKnowledgeId), lookups: e.lookups.filter(isLookupName), body });
  }
  const owner = new Map<string, string>();
  for (const e of experts) {
    for (const l of e.lookups) {
      const first = owner.get(l);
      if (first) problems.push(`company/chat/experts: lookup "${l}" is on both "${first}" and "${e.id}"`);
      else owner.set(l, e.id);
    }
  }
  return experts;
}

export function parseChatHarness(dir: string): ChatHarness {
  const problems: string[] = [];
  const routerText = readFile(dir, "router.md", problems);
  const flagsText = readFile(dir, "flags.md", problems);
  const sharedText = readFile(dir, "shared.md", problems);
  const composerText = readFile(dir, "composer.md", problems);
  const experts = parseExperts(dir, problems);
  if (routerText === null || flagsText === null || sharedText === null || composerText === null) return { ok: false, problems };

  const routerMatter = matter(routerText);
  const router = RouterFile.safeParse(routerMatter.data);
  const flagsFile = FlagsFile.safeParse(matter(flagsText).data);
  const sharedMatter = matter(sharedText);
  const sharedFile = SharedFile.safeParse(sharedMatter.data);
  if (!flagsFile.success) problems.push(...zodProblems("flags.md", flagsFile.error));
  if (!sharedFile.success) problems.push(...zodProblems("shared.md", sharedFile.error));
  const composerMatter = matter(composerText);
  const composerFile = ComposerFile.safeParse(composerMatter.data);
  if (!router.success) problems.push(...zodProblems("router.md", router.error));
  if (!composerFile.success) problems.push(...zodProblems("composer.md", composerFile.error));
  if (!router.success || !flagsFile.success || !sharedFile.success || !composerFile.success) return { ok: false, problems };
  const sharedBody = sharedMatter.content.trim();
  if (!sharedBody) problems.push("company/chat/shared.md has no instructions");
  const replyFormat = replyFormatOf(sharedBody);
  if (!replyFormat) problems.push(`company/chat/shared.md has no paragraph starting "${REPLY_FORMAT_LEAD}" for the Composer`);
  const composerBody = composerMatter.content.trim();
  if (!composerBody) problems.push("company/chat/composer.md has no instructions");
  const composerModel = composerFile.data.model;
  if (!isAiModelId(composerModel)) problems.push(`company/chat/composer.md: model "${composerModel}" is not in AI_MODELS`);

  const model = router.data.model;
  if (!isAiModelId(model)) problems.push(`company/chat/router.md: model "${model}" is not in AI_MODELS`);
  const body = routerMatter.content.trim();
  if (!body) problems.push("company/chat/router.md has no instructions");
  const expertIds = router.data.experts.map((e) => e.id);
  if (new Set(expertIds).size !== expertIds.length) problems.push("company/chat/router.md: an Expert id appears twice");
  const fileIds = experts.map((e) => e.id);
  if (new Set(fileIds).size !== fileIds.length) problems.push("company/chat/experts: an Expert id appears twice");
  for (const id of expertIds) if (!fileIds.includes(id)) problems.push(`company/chat/router.md names Expert "${id}", which has no file in experts/`);
  for (const id of fileIds) if (!expertIds.includes(id)) problems.push(`company/chat/experts/${id}.md is an Expert router.md does not name`);

  const flags = byId("flags.md", "Flag", flagsFile.data.flags, FLAG_PRIORITY, problems);
  const lines = byId("flags.md", "Fixed line", flagsFile.data.lines, FIXED_LINE_IDS, problems);
  for (const f of flagsFile.data.flags) {
    if (!Object.hasOwn(HANDOFF_REASON_LABEL, f.reason)) problems.push(`company/chat/flags.md: Flag "${f.id}" has unknown reason "${f.reason}"`);
  }
  if (problems.length > 0 || !isAiModelId(model) || !isAiModelId(composerModel) || !replyFormat) return { ok: false, problems };

  const unapproved = [...flagsFile.data.flags, ...flagsFile.data.lines].filter((e) => !e.approved).map((e) => e.id);
  return {
    ok: true,
    router: { model, body, experts: router.data.experts },
    composer: { model: composerModel, system: `${composerBody}\n\n${replyFormat}` },
    shared: {
      body: sharedBody,
      answerThis: sharedFile.data.answer_this,
      firstTwoOnly: sharedFile.data.first_two_only,
      uncovered: sharedFile.data.uncovered,
    },
    experts: router.data.experts.flatMap((r) => experts.filter((e) => e.id === r.id)),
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

export function expertById(harness: Extract<ChatHarness, { ok: true }>, id: string): ChatExpert | null {
  return harness.experts.find((e) => e.id === id) ?? null;
}

export type HarnessState = "ok" | "unapproved" | "broken";

export function harnessState(harness: ChatHarness): HarnessState {
  if (!harness.ok) return "broken";
  return harness.unapproved.length > 0 ? "unapproved" : "ok";
}
