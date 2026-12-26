import { NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth/admin";
import { usesPostalCode } from "@/lib/shipping/countries";

export const runtime = "nodejs";

const CreateAddressSchema = z.object({
  label: z.string().trim().optional(),
  recipient: z.string().trim().min(1),
  line1: z.string().trim().min(1),
  line2: z.string().trim().optional(),
  city: z.string().trim().min(1),
  state: z.string().trim().optional(),
  postal_code: z.string().trim().default(""),
  country: z.string().trim().toUpperCase().length(2, "Use a 2-letter country code").default("SG"),
  phone: z.string().trim().optional(),
  is_default: z.boolean().optional().default(false),
}).refine((a) => !usesPostalCode(a.country) || a.postal_code.length > 0, {
  message: "Postal code is required",
  path: ["postal_code"],
});

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("customers");
  if (denied) return denied;

  const { id } = await params;
  const admin = supabaseAdmin();

  const { data, error } = await admin
    .from("customer_addresses")
    .select("*")
    .eq("customer_id", id)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, rows: data ?? [] });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("customers-edit");
  if (denied) return denied;

  const { id } = await params;
  const body = await req.json().catch(() => null);
  const parsed = CreateAddressSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const admin = supabaseAdmin();

  const { error: customerError } = await admin
    .from("customers")
    .select("id")
    .eq("id", id)
    .single();

  if (customerError) return NextResponse.json({ error: "Customer not found" }, { status: 404 });

  if (parsed.data.is_default) {
    const { error: unsetError } = await admin
      .from("customer_addresses")
      .update({ is_default: false })
      .eq("customer_id", id)
      .eq("is_default", true);

    if (unsetError) return NextResponse.json({ error: unsetError.message }, { status: 500 });
  }

  const { data, error } = await admin
    .from("customer_addresses")
    .insert({ ...parsed.data, customer_id: id })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, row: data });
}
