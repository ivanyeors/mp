import { NextResponse } from "next/server";
import { handOffChat, loadChat, toChatView } from "@/lib/support/chat";
import { chatError, openChat, rateLimited } from "@/lib/support/chat-http";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const limited = await rateLimited(req, "support-chat-handoff", 10, 60_000);
  if (limited) return limited;
  const { id } = await params;
  try {
    const opened = await openChat(req, id);
    if (!opened.ok) return opened.response;
    await handOffChat(opened.chat.id, "customer_asked");
    const chat = (await loadChat(opened.chat.id)) ?? opened.chat;
    return NextResponse.json({ chat: toChatView(chat) });
  } catch (err) {
    console.error("[support/chat] handoff failed:", err);
    return chatError("We couldn't reach the team just now. Please try again, or message us on WhatsApp.", 500);
  }
}
