import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { serveSizingPhoto, SIZING_PHOTO_VIEWS } from "@/lib/results/admin/sizing-photos";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ParamsSchema = z.object({ id: z.string().uuid(), view: z.enum(SIZING_PHOTO_VIEWS) });

export async function GET(_req: Request, ctx: { params: Promise<{ id: string; view: string }> }) {
  const denied = await requireAdmin("results");
  if (denied) return denied;
  const parsed = ParamsSchema.safeParse(await ctx.params);
  if (!parsed.success) return NextResponse.json({ error: "Invalid photo" }, { status: 400 });
  return serveSizingPhoto(supabaseAdmin(), parsed.data.id, parsed.data.view);
}
