import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { readResultSizingPhoto, SIZING_PHOTO_VIEWS } from "@/lib/results/admin/sizing-photos";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ParamsSchema = z.object({ id: z.string().uuid(), view: z.enum(SIZING_PHOTO_VIEWS) });

const REFUSED = {
  not_found: { status: 404, error: "No photo for this view" },
  drive_not_connected: { status: 503, error: "Google Drive for Sizing photos isn't connected" },
  drive_failed: { status: 502, error: "Google Drive couldn't send this photo" },
  not_an_image: { status: 415, error: "The stored photo isn't an image this page can show" },
} as const;

export async function GET(_req: Request, ctx: { params: Promise<{ id: string; view: string }> }) {
  const denied = await requireAdmin("results");
  if (denied) return denied;
  const parsed = ParamsSchema.safeParse(await ctx.params);
  if (!parsed.success) return NextResponse.json({ error: "Invalid photo" }, { status: 400 });

  const read = await readResultSizingPhoto(supabaseAdmin(), parsed.data.id, parsed.data.view).catch((e: unknown) => {
    console.error(`[sizing-photo] ${parsed.data.id} ${parsed.data.view} could not be read for Staff:`, e instanceof Error ? e.message : e);
    return null;
  });
  if (!read) return NextResponse.json({ error: "Could not read this photo" }, { status: 500 });
  if (!read.ok) {
    if (read.message) console.error(`[sizing-photo] ${parsed.data.id} ${parsed.data.view} ${read.reason}: ${read.message}`);
    const { status, error } = REFUSED[read.reason];
    return NextResponse.json({ error }, { status });
  }

  return new Response(new Uint8Array(read.photo.bytes), {
    headers: {
      "Content-Type": read.photo.mimeType,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
