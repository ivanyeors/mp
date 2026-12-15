import { NextResponse } from "next/server";
import { z } from "zod";

import { getAdminContext, requireAdmin } from "@/lib/auth/admin";
import { recordAdminAction } from "@/lib/auth/audit";
import { screenableImage } from "@/lib/ai/photo-screening";
import { staffFittingOf } from "@/lib/fitting-import/records";
import { STAFF_FITTING_PHOTO_VIEWS, type StaffFittingPhotoView } from "@/lib/fitting-import/staff-fitting";
import { sizingPhotoAsWebp } from "@/lib/results/sizing-photo-webp";
import { supabaseAdmin } from "@/lib/supabase/server";
import { UUID } from "../../../staff-record";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; fittingId: string; view: string }> };

const PRIVATE = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } as const;
const WEBP_PREFIX = "data:image/webp;base64,";

const UploadSchema = z.object({
  dataUrl: z
    .string()
    .min(32)
    .max(8_000_000)
    .refine((v) => v.startsWith("data:image/") && v.includes(";base64,")),
});

const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: PRIVATE });

const isView = (v: string): v is StaffFittingPhotoView => (STAFF_FITTING_PHOTO_VIEWS as readonly string[]).includes(v);

async function staffFittingPhoto(p: { id: string; fittingId: string; view: string }) {
  if (!UUID.test(p.id) || !UUID.test(p.fittingId) || !isView(p.view)) return null;
  if (!(await staffFittingOf(p.id, p.fittingId))) return null;
  return { customerId: p.id, fittingId: p.fittingId, view: p.view };
}

export async function GET(_req: Request, { params }: Params) {
  const denied = await requireAdmin("customers");
  if (denied) return denied;

  const photo = await staffFittingPhoto(await params).catch(() => null);
  if (!photo) return fail(404, "Photo not found");

  const { data, error } = await supabaseAdmin()
    .from("customer_fitting_photos")
    .select("data_url")
    .eq("fitting_id", photo.fittingId)
    .eq("view", photo.view)
    .maybeSingle<{ data_url: string }>();
  if (error) return fail(500, "Could not read the photo");
  if (!data?.data_url.startsWith(WEBP_PREFIX)) return fail(404, "Photo not found");

  return new NextResponse(new Uint8Array(Buffer.from(data.data_url.slice(WEBP_PREFIX.length), "base64")), {
    status: 200,
    headers: { ...PRIVATE, "Content-Type": "image/webp" },
  });
}

export async function PUT(req: Request, { params }: Params) {
  const denied = await requireAdmin("customer-fittings");
  if (denied) return denied;
  const ctx = await getAdminContext();
  if (!ctx) return fail(401, "Unauthorized");

  const photo = await staffFittingPhoto(await params);
  if (!photo) return fail(404, "Only a fitting Staff recorded here can carry photos.");

  const parsed = UploadSchema.safeParse(await req.json().catch(() => null));
  const image = parsed.success ? screenableImage(parsed.data.dataUrl) : null;
  if (!image) return fail(422, "Please use a JPEG or PNG photo.");
  const stored = await sizingPhotoAsWebp(image);
  if (!stored) return fail(422, "We couldn't read this photo. Please use another one.");

  // ponytail: the photo is kept in the database as a WebP data URL, a few hundred KB a row. Fine for the photos Staff add by hand; if they grow past a few thousand, move them to Drive as sizing photos are (ADR 0059).
  const { error } = await supabaseAdmin()
    .from("customer_fitting_photos")
    .upsert(
      { fitting_id: photo.fittingId, view: photo.view, data_url: stored.dataUrl, uploaded_at: new Date().toISOString() },
      { onConflict: "fitting_id,view" },
    );
  if (error) return fail(500, error.message);

  await recordAdminAction({
    actor: ctx,
    action: "customer_fitting.photo",
    entityType: "customer",
    entityId: photo.customerId,
    after: { fitting_id: photo.fittingId, view: photo.view, bytes: stored.byteSize },
  });

  return NextResponse.json({ ok: true }, { headers: PRIVATE });
}

export async function DELETE(_req: Request, { params }: Params) {
  const denied = await requireAdmin("customer-fittings");
  if (denied) return denied;
  const ctx = await getAdminContext();
  if (!ctx) return fail(401, "Unauthorized");

  const photo = await staffFittingPhoto(await params);
  if (!photo) return fail(404, "Photo not found");

  const { error } = await supabaseAdmin()
    .from("customer_fitting_photos")
    .delete()
    .eq("fitting_id", photo.fittingId)
    .eq("view", photo.view);
  if (error) return fail(500, error.message);

  await recordAdminAction({
    actor: ctx,
    action: "customer_fitting.photo_remove",
    entityType: "customer",
    entityId: photo.customerId,
    before: { fitting_id: photo.fittingId, view: photo.view },
  });

  return NextResponse.json({ ok: true }, { headers: PRIVATE });
}
