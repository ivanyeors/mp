import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminContext } from "@/lib/auth/admin";
import { inviteMember, listMembers, listRoles } from "@/lib/auth/members";
import { directoryRoles } from "@/lib/auth/role-summary";

export const runtime = "nodejs";

const InviteSchema = z.object({
  email: z.string().trim().email().max(320),
  role_id: z.string().uuid(),
  profile_name: z.string().trim().max(120).nullish(),
});

export async function GET() {
  let ctx;
  try {
    ctx = await requireAdminContext("users");
  } catch (denied) {
    return denied as NextResponse;
  }
  try {
    const [members, roles] = await Promise.all([listMembers(), listRoles()]);
    return NextResponse.json({ ok: true, members, roles: directoryRoles(ctx, roles) });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Failed to load" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  let ctx;
  try {
    ctx = await requireAdminContext("users-edit");
  } catch (denied) {
    return denied as NextResponse;
  }

  const parsed = InviteSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }
  try {
    const result = await inviteMember(ctx, {
      email: parsed.data.email,
      roleId: parsed.data.role_id,
      profileName: parsed.data.profile_name,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ ok: true, member: result.member, emailSent: result.emailSent }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Failed to invite" }, { status: 500 });
  }
}
