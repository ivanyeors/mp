import { NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/admin";
import { grantReviewChecked } from "@/lib/points/activity";

export const runtime = "nodejs";

const UpdateReviewSchema = z.object({
  status: z.enum(["pending", "approved", "rejected"]).optional(),
  author_name: z.string().trim().min(1).max(200).optional(),
  rating: z.number().int().min(1).max(5).optional(),
  title: z.string().trim().max(300).nullable().optional(),
  body: z.string().trim().nullable().optional(),
}).partial();

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("products");
  if (denied) return denied;

  const { id } = await params;
  const body = await req.json().catch(() => null);
  const parsed = UpdateReviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const admin = supabaseAdmin();

  const approving = parsed.data.status === "approved";
  let wasApproved = false;
  if (approving) {
    const { data: before, error: beforeError } = await admin.from("product_reviews").select("status").eq("id", id).maybeSingle();
    if (beforeError) return NextResponse.json({ error: beforeError.message }, { status: 500 });
    wasApproved = before?.status === "approved";
  }

  const { data, error } = await admin
    .from("product_reviews")
    .update(parsed.data)
    .eq("id", id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (approving && !wasApproved && data?.status === "approved") await grantReviewChecked(admin, id);
  return NextResponse.json({ ok: true, row: data });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("products");
  if (denied) return denied;

  const { id } = await params;
  const admin = supabaseAdmin();
  const { error } = await admin.from("product_reviews").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
