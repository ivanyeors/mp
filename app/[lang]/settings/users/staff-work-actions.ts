"use server";

import { z } from "zod";
import { assertAdmin } from "@/lib/auth/admin";
import {
  isStaffWorkCursor,
  staffWorkRange,
  staffWorkResults,
  staffWorkSummary,
  type StaffWorkResultsPage,
  type StaffWorkSummary,
} from "@/lib/staff/work";
import { STAFF_WORK_KINDS } from "@/lib/staff/work-kinds";

const UUID = z.string().uuid();

const Range = z
  .object({ from: z.string(), to: z.string() })
  .transform((v, ctx) => {
    const range = staffWorkRange(v.from, v.to);
    if (!range) ctx.addIssue({ code: "custom", message: "Pick a date range of at most 366 days." });
    return range ?? z.NEVER;
  });

const SummaryQuery = z.object({
  from: z.string(),
  to: z.string(),
  scope: z.union([z.literal("all"), UUID]),
});

const ResultsQuery = z.object({
  from: z.string(),
  to: z.string(),
  who: z.object({ memberId: UUID, profileId: UUID.nullable() }).strict(),
  kind: z.enum(["all", ...STAFF_WORK_KINDS]).default("all"),
  cursor: z.string().refine(isStaffWorkCursor).nullable().default(null),
});

function parsed<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new Error(result.error.issues[0]?.message ?? "Invalid request");
  return result.data;
}

export async function loadStaffWorkSummary(input: {
  from: string;
  to: string;
  scope: "all" | string;
}): Promise<StaffWorkSummary> {
  await assertAdmin("users-staff-work");
  const query = parsed(SummaryQuery, input);
  return staffWorkSummary({ range: parsed(Range, query), scope: query.scope });
}

export async function loadStaffWorkResults(input: {
  from: string;
  to: string;
  who: { memberId: string; profileId: string | null };
  kind?: "all" | (typeof STAFF_WORK_KINDS)[number];
  cursor?: string | null;
}): Promise<StaffWorkResultsPage> {
  await assertAdmin("users-staff-work");
  const query = parsed(ResultsQuery, input);
  return staffWorkResults({ range: parsed(Range, query), who: query.who, kind: query.kind, cursor: query.cursor });
}
