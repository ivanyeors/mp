import { NextResponse } from "next/server";
import { getAdminContext, requireAdmin } from "@/lib/auth/admin";
import { cardGuide } from "@/lib/admin-docs/registry";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ guide: string }> }) {
  const denied = await requireAdmin("docs");
  if (denied) return denied;

  const { guide: slug } = await params;
  const ctx = await getAdminContext();
  return NextResponse.json({ guide: ctx ? cardGuide(slug, ctx.permissions) : null });
}
