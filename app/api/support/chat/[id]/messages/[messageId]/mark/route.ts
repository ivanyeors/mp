import { NextResponse } from "next/server";
import { chatError, openChat, rateLimited } from "@/lib/support/chat-http";
import { markAiReplyUnhelpful } from "@/lib/support/chat-marks";

export const runtime = "nodejs";
export const maxDuration = 15;

export async function POST(req: Request, { params }: { params: Promise<{ id: string; messageId: string }> }) {
  const limited = await rateLimited(req, "support-chat-mark", 20, 60_000);
  if (limited) return limited;
  const { id, messageId } = await params;
  try {
    const opened = await openChat(req, id);
    if (!opened.ok) return opened.response;
    const result = await markAiReplyUnhelpful(opened.chat.id, messageId);
    if (result === "not_found") return chatError("Message not found.", 404);
    if (result === "not_markable") return chatError("Only an AI reply can be marked.", 409);
    return NextResponse.json({ messageId, aiMark: "unhelpful", changed: result === "marked" });
  } catch (err) {
    console.error("[support/chat] mark failed:", err);
    return chatError("We couldn't save that. Please try again.", 500);
  }
}
