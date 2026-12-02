"use server";

import { z } from "zod";
import { assertAdmin } from "@/lib/auth/admin";
import { invalidateTag } from "@/lib/cache/invalidate";
import { saveDone } from "@/lib/company/done";
import { COMPANY_OUTPUTS_TAG } from "@/lib/company/load";

export async function refreshCompanyOutputs(): Promise<void> {
  await assertAdmin("company");
  invalidateTag(COMPANY_OUTPUTS_TAG);
}

const DoneInput = z.object({
  ref: z.string().trim().min(1).max(1000),
  agent: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  done: z.boolean(),
});

export async function setCompanyDone(input: z.input<typeof DoneInput>): Promise<void> {
  const ctx = await assertAdmin("company");
  const { ref, agent, done } = DoneInput.parse(input);
  await saveDone({ ref, agent, done, by: ctx.memberId });
}
