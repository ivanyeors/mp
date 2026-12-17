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
  let saveError: string | null = null;
  try {
    await saveChatAiSettings(admin, parsed.data);
  } catch (err) {
    saveError = err instanceof Error ? err.message : "Unknown error";
  }
  const after = await readChatAiSettings(admin);
  const stored = after.ok ? after.settings : saveError ? null : parsed.data;
  invalidateTag("site-settings");
  if (stored && (!saveError || JSON.stringify(stored) !== JSON.stringify(before.settings))) {
    await recordAdminAction({
      actor: ctx,
      action: "settings.chat_ai",
      entityType: "site_setting",
      entityId: "chat_ai",
      before: before.settings,
      after: stored,
    });
  }
  if (saveError) return NextResponse.json({ error: saveError, settings: stored }, { status: 500 });
  return NextResponse.json({ ok: true, settings: stored });
}
