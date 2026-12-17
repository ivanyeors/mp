import { NextResponse } from "next/server";
import { invalidateTag } from "@/lib/cache/invalidate";
import { requireAdminContext } from "@/lib/auth/admin";
import { recordAdminAction } from "@/lib/auth/audit";
import { supabaseAdmin } from "@/lib/supabase/server";
import { readChatAiSettings, saveChatAiSettings } from "@/lib/ai/settings";
import { ChatAiSettingsSchema } from "@/lib/ai/chat-settings";

export const runtime = "nodejs";

export async function PUT(req: Request) {
  let ctx;
  try {
    ctx = await requireAdminContext("api-configs");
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
  try {
    await saveChatAiSettings(admin, parsed.data);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Unknown error" }, { status: 500 });
  }
  const after = await readChatAiSettings(admin);
  invalidateTag("site-settings");
  await recordAdminAction({
    actor: ctx,
    action: "settings.chat_ai",
    entityType: "site_setting",
    entityId: "chat_ai",
    before: before.settings,
    after: after.ok ? after.settings : parsed.data,
  });
  return NextResponse.json({ ok: true, settings: after.ok ? after.settings : parsed.data });
}
