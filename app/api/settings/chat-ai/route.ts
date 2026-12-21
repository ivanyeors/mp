import { NextResponse } from "next/server";
import { invalidateTag } from "@/lib/cache/invalidate";
import { requireAdminContext } from "@/lib/auth/admin";
import { recordAdminAction } from "@/lib/auth/audit";
import { supabaseAdmin } from "@/lib/supabase/server";
import { readChatAiSettings, saveChatAiSettings } from "@/lib/ai/settings";
import { ChatAiSettingsSchema, chatAiAuditView, type ChatAiSettings } from "@/lib/ai/chat-settings";

export const runtime = "nodejs";

export async function PUT(req: Request) {
  let ctx;
  try {
    ctx = await requireAdminContext("api-configs-edit");
  } catch (res) {
    return res as NextResponse;
  }

  const parsed = ChatAiSettingsSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json({ error: issue?.message ?? "Check the settings", field: issue?.path.join(".") }, { status: 400 });
  }

  const admin = supabaseAdmin();
  const before = await readChatAiSettings(admin);
  if (!before.ok) return NextResponse.json({ error: before.error }, { status: 500 });
  const saved = await saveChatAiSettings(admin, parsed.data);
  if (!saved.ok && saved.wrote === "nothing") return NextResponse.json({ error: saved.error, aiOff: false }, { status: 500 });

  const stored: ChatAiSettings = saved.ok
    ? parsed.data
    : { ...parsed.data, enabled: false, testEmails: saved.wrote === "switch_off" ? before.settings.testEmails : parsed.data.testEmails };
  invalidateTag("site-settings");
  await recordAdminAction({
    actor: ctx,
    action: "settings.chat_ai",
    entityType: "site_setting",
    entityId: "chat_ai",
    before: chatAiAuditView(before.settings),
    after: chatAiAuditView(stored),
  });
  if (!saved.ok) return NextResponse.json({ error: saved.error, aiOff: true }, { status: 500 });
  return NextResponse.json({ ok: true, settings: stored });
}
