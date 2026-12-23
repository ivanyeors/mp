import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import {
  ProfilePhotoError,
  addProfilePhoto,
  listProfilePhotos,
  removeProfilePhoto,
} from "@/lib/media-assets/google-profile";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function refusal(error: unknown, fallback: string) {
  if (error instanceof ProfilePhotoError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error("[google-profile-photos]", error);
  return NextResponse.json({ error: fallback }, { status: 500 });
}

export async function GET() {
  const denied = await requireAdmin("media");
  if (denied) return denied;

  try {
    return NextResponse.json({ ok: true, ...(await listProfilePhotos()) });
  } catch (error) {
    return refusal(error, "Couldn't read the photos on Google.");
  }
}

export async function POST(req: Request) {
  const denied = await requireAdmin("media-edit");
  if (denied) return denied;

  const body = (await req.json().catch(() => null)) as { asset_id?: unknown; category?: unknown } | null;
  try {
    const photo = await addProfilePhoto(supabaseAdmin(), { assetId: body?.asset_id, category: body?.category });
    return NextResponse.json({ ok: true, photo }, { status: 201 });
  } catch (error) {
    return refusal(error, "Couldn't send the photo to Google.");
  }
}

export async function DELETE(req: Request) {
  const denied = await requireAdmin("media-edit");
  if (denied) return denied;

  try {
    await removeProfilePhoto(new URL(req.url).searchParams.get("name"));
    return NextResponse.json({ ok: true });
  } catch (error) {
    return refusal(error, "Couldn't remove the photo from Google.");
  }
}
