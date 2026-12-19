"use server";

import { assertAdmin } from "@/lib/auth/admin";
import { getLifecycleSummary } from "@/lib/crm/lifecycle-summary-server";
import { getReturningCustomers } from "@/lib/crm/returning-customers-server";

export async function getRetention() {
  await assertAdmin("analytics");
  const [lifecycle, returning] = await Promise.all([getLifecycleSummary(), getReturningCustomers()]);
  return { lifecycle, returning };
}
