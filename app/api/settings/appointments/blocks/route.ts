import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/admin";
import { createBlockEvent, deleteBlockEvent } from "@/lib/appointments/calendar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BLOCK_MS = 31 * 24 * 60 * 60 * 1000;

const PostSchema = z.object({ start: z.string().min(1), end: z.string().min(1) });

export async function POST(req: Request) {
  const denied = await requireAdmin("appointments-edit");
  if (denied) return denied;

  const parsed = PostSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "start and end are required" }, { status: 400 });
  const startMs = Date.parse(parsed.data.start);
  const endMs = Date.parse(parsed.data.end);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs >= endMs || endMs - startMs > MAX_BLOCK_MS) {
    return NextResponse.json({ error: "Pick a block of up to 31 days that ends after it starts" }, { status: 400 });
  }

  try {
    const eventId = await createBlockEvent(new Date(startMs).toISOString(), new Date(endMs).toISOString());
    return NextResponse.json({ ok: true, eventId });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Couldn't add the block to Google Calendar" },
      { status: 502 },
    );
  }
}

export async function DELETE(req: Request) {
  const denied = await requireAdmin("appointments-edit");
  if (denied) return denied;

  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

  try {
    const outcome = await deleteBlockEvent(id);
    if (outcome === "not_a_block") {
      return NextResponse.json({ error: "That event was not blocked from this page" }, { status: 409 });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Couldn't remove the block from Google Calendar" },
      { status: 502 },
    );
  }
}
