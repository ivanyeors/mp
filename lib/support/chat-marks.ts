import { supabaseAdmin } from "@/lib/supabase/server";

export type CustomerMarkResult = "marked" | "already" | "not_found" | "not_markable";

const ID = /^\d{1,18}$/;

export async function markAiReplyUnhelpful(chatId: string, messageId: string, now: Date = new Date()): Promise<CustomerMarkResult> {
  if (!ID.test(messageId)) return "not_found";
  const { data: marked, error } = await supabaseAdmin()
    .from("support_chat_messages")
    .update({ ai_customer_mark: "unhelpful", ai_marked_at: now.toISOString() })
    .eq("id", Number(messageId))
    .eq("chat_id", chatId)
    .eq("sender", "ai")
    .not("ai_model", "is", null)
    .is("ai_customer_mark", null)
    .select("id");
  if (error) throw new Error(`support chat mark failed: ${error.message}`);
  if ((marked ?? []).length) return "marked";
  const { data: row, error: readError } = await supabaseAdmin()
    .from("support_chat_messages")
    .select("sender,ai_model,ai_customer_mark")
    .eq("id", Number(messageId))
    .eq("chat_id", chatId)
    .maybeSingle();
  if (readError) throw new Error(`support chat mark read failed: ${readError.message}`);
  const found = row as { sender: string; ai_model: string | null; ai_customer_mark: string | null } | null;
  if (!found) return "not_found";
  if (found.sender !== "ai" || !found.ai_model) return "not_markable";
  return "already";
}

const WRONG = /^(\/wrong(@\w+)?|wrong)$/i;

export function isWrongMark(text: string): boolean {
  return WRONG.test(text.trim());
}

export function isWrongCommand(text: string): boolean {
  return isWrongMark(text) && text.trim().startsWith("/");
}

export type StaffMarkResult = "marked" | "already" | "not_ai";

export async function markAiReplyWrong(telegramMessageId: number, now: Date = new Date()): Promise<StaffMarkResult> {
  const { data: marked, error } = await supabaseAdmin()
    .from("support_chat_messages")
    .update({ ai_staff_mark: "wrong", ai_marked_at: now.toISOString() })
    .eq("telegram_message_id", telegramMessageId)
    .eq("sender", "ai")
    .is("ai_staff_mark", null)
    .select("id");
  if (error) throw new Error(`support chat wrong mark failed: ${error.message}`);
  if ((marked ?? []).length) return "marked";
  const { data: row, error: readError } = await supabaseAdmin()
    .from("support_chat_messages")
    .select("sender")
    .eq("telegram_message_id", telegramMessageId)
    .maybeSingle();
  if (readError) throw new Error(`support chat wrong mark read failed: ${readError.message}`);
  return (row as { sender: string } | null)?.sender === "ai" ? "already" : "not_ai";
}

export const WRONG_MARKED_REPLY = "Marked wrong. The customer saw nothing, and the AI is still answering this chat.";
export const WRONG_ALREADY_REPLY = "That AI answer is already marked wrong.";
export const WRONG_NOT_AI_REPLY = "/wrong marks one of the AI's 🤖 answers: reply it to that answer. Nothing reached the customer.";
