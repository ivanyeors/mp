import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const MIGRATION = "supabase/migrations/20261217180000_support_chat_ai_replies.sql";
const sql = readFileSync(MIGRATION, "utf8").replace(/--[^\n]*/g, "").replace(/\s+/g, " ").toLowerCase();

function functionBody(name: string): string {
  const start = sql.indexOf(`create or replace function public.${name}(`);
  expect(start, `${name} is defined`).toBeGreaterThanOrEqual(0);
  const open = sql.indexOf("$$", start);
  const close = sql.indexOf("$$", open + 2);
  return sql.slice(start, close + 2);
}

describe("insert_ai_reply, the one way an AI reply is stored (read from the migration)", () => {
  const body = functionBody("insert_ai_reply");
  const refusal = body.slice(body.indexOf(" if "), body.indexOf("end if;"));

  it("locks the chat row before it decides", () => {
    expect(body).toContain("select * into v_chat from support_chats where id = p_chat_id for update;");
    expect(body.indexOf("for update")).toBeLessThan(body.indexOf(" if "));
  });

  it("refuses unless the chat is the AI's, open, waiting for this answer, holds no Team reply and is under 200 messages", () => {
    expect(refusal).toContain("not found or p_answers is null");
    expect(refusal).toContain("or v_chat.handler <> 'ai'");
    expect(refusal).toContain("or v_chat.status <> 'open'");
    expect(refusal).toContain("or v_chat.ai_pending_message_id is distinct from p_answers");
    expect(refusal).toContain("or exists (select 1 from support_chat_messages where chat_id = p_chat_id and sender = 'staff')");
    expect(refusal).toContain("or (select count(*) from support_chat_messages where chat_id = p_chat_id) >= 200 then return null;");
  });

  it("replaces the seven-argument version, so no older overload stays callable", () => {
    const drop = sql.indexOf("drop function if exists public.insert_ai_reply(uuid, bigint, text, text, text, int, int);");
    expect(drop).toBeGreaterThanOrEqual(0);
    expect(drop).toBeLessThan(sql.indexOf("create or replace function public.insert_ai_reply("));
  });

  it("is server-only", () => {
    expect(body).toContain("security definer set search_path = public");
    const signature = "public.insert_ai_reply(uuid, bigint, text, text, text, int, int, text, text)";
    expect(sql).toContain(`revoke all on function ${signature} from public;`);
    expect(sql).toContain(`revoke all on function ${signature} from anon, authenticated;`);
    expect(sql).toContain(`grant execute on function ${signature} to service_role;`);
    expect(sql).not.toMatch(/grant execute on function public\.insert_ai_reply\([^)]*\) to (?!service_role)/);
  });
});

describe("the pending pair is set with the customer message (read from the migration)", () => {
  it("fires after each customer message and marks only an open AI chat", () => {
    expect(sql).toContain(
      "create trigger support_chat_messages_mark_ai_pending after insert on public.support_chat_messages for each row when (new.sender = 'customer') execute function public.support_chat_mark_ai_pending();",
    );
    const body = functionBody("support_chat_mark_ai_pending");
    expect(body).toContain("set ai_pending_message_id = new.id, ai_pending_at = now() where id = new.chat_id and handler = 'ai' and status = 'open';");
  });
});
