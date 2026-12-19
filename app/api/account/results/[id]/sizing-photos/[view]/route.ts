import { NextResponse } from "next/server";
import { z } from "zod";
import { signedInCustomer } from "@/lib/results/access";
import { accountOwnsResult } from "@/lib/results/account-results";
import { serveSizingPhoto, SIZING_PHOTO_VIEWS } from "@/lib/results/admin/sizing-photos";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ParamsSchema = z.object({ id: z.string().uuid(), view: z.enum(SIZING_PHOTO_VIEWS) });

export async function GET(_req: Request, ctx: { params: Promise<{ id: string; view: string }> }) {
  const parsed = ParamsSchema.safeParse(await ctx.params);
  if (!parsed.success) return NextResponse.json({ error: "Invalid photo" }, { status: 400 });
  const customer = await signedInCustomer();
  if (!customer) return NextResponse.json({ error: "Sign in to see this photo" }, { status: 401 });

  const admin = supabaseAdmin();
  const { data: result, error } = await admin
    .from("mp_config_responses")
    .select("customer_id, customer_email")
    .eq("id", parsed.data.id)
    .maybeSingle();
  if (error) return NextResponse.json({ error: "Could not read this photo" }, { status: 500 });
  const owned = result as { customer_id: string | null; customer_email: string | null } | null;
  if (!owned || !accountOwnsResult(customer, owned)) {
    return NextResponse.json({ error: "No photo for this view" }, { status: 404 });
  }
  return serveSizingPhoto(admin, parsed.data.id, parsed.data.view, { checkedOnly: true });
}
