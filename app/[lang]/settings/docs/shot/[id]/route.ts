import { readFile } from "node:fs/promises";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { SHOT_MANIFEST } from "@/lib/admin-docs/registry";
import { shotFilePath } from "@/lib/admin-docs/shot-file";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("docs");
  if (denied) return denied;

  const { id } = await params;
  if (!Object.hasOwn(SHOT_MANIFEST, id)) return NextResponse.json({ error: "No such screenshot" }, { status: 404 });

  try {
    const body = await readFile(shotFilePath(id));
    return new NextResponse(new Uint8Array(body), {
      headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=31536000, immutable" },
    });
  } catch {
    return NextResponse.json({ error: "No such screenshot" }, { status: 404 });
  }
}
