"use server";

import { assertAdmin } from "@/lib/auth/admin";
import { hasPermission } from "@/lib/auth/permissions";
import { readStarCatchFigures } from "@/lib/analytics/star-catch";
import { supabaseAdmin } from "@/lib/supabase/server";

export async function getStarCatchFigures() {
  const ctx = await assertAdmin("analytics");
  return readStarCatchFigures(supabaseAdmin(), { withCustomers: hasPermission(ctx, "customers"), now: Date.now() });
}
