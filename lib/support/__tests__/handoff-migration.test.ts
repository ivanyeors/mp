import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const MIGRATION = "supabase/migrations/20261218090000_support_chat_handoff.sql";
const sql = readFileSync(MIGRATION, "utf8").replace(/--[^\n]*/g, "").replace(/\s+/g, " ").toLowerCase();

describe("the Handoff notice migration (read from the file)", () => {
  it("adds the notice columns, idempotently", () => {
    for (const col of ["handoff_summary text", "handoff_telegram_message_id bigint", "handoff_posted_at timestamptz", "handoff_notice_claimed_at timestamptz", "handoff_reminded_at timestamptz", "team_replied_at timestamptz"]) {
      expect(sql).toContain(`add column if not exists ${col}`);
    }
  });

  it("bounds the summary and keeps one chat per notice id", () => {
    expect(sql).toContain("check (handoff_summary is null or char_length(handoff_summary) <= 600)");
    expect(sql).toContain(
      "create unique index if not exists support_chats_handoff_telegram_message_id_key on public.support_chats (handoff_telegram_message_id) where handoff_telegram_message_id is not null;",
    );
  });

  it("is safe to apply before the code: no data change, RLS on, the only grant is insert_ai_reply to service_role", () => {
    const outsideFunctions = sql.replace(/\$\$[\s\S]*?\$\$/g, "");
    expect(outsideFunctions).not.toMatch(/\b(drop table|drop column|delete from|truncate|update |insert into|disable row level security|create policy)\b/);
    expect(sql.match(/\bgrant [^;]*;/g)).toEqual([
      "grant execute on function public.insert_ai_reply(uuid, bigint, text, text, text, int, int, text, text, text) to service_role;",
    ]);
    expect(sql).toContain("alter table public.support_chat_telegram_notes enable row level security;");
    expect(sql).toContain("revoke all on public.support_chat_telegram_notes from anon, authenticated;");
  });

  it("stores the AI's Handoff summary in the same insert_ai_reply write, and drops the nine-argument version", () => {
    const sig = "public.insert_ai_reply(uuid, bigint, text, text, text, int, int, text, text, text)";
    const drop = sql.indexOf("drop function if exists public.insert_ai_reply(uuid, bigint, text, text, text, int, int, text, text);");
    expect(drop).toBeGreaterThan(-1);
    expect(drop).toBeLessThan(sql.indexOf("create or replace function public.insert_ai_reply("));
    expect(sql).toContain("p_handoff_summary text default null");
    expect(sql).toContain("handoff_summary = case when p_handoff_reason is null then handoff_summary else p_handoff_summary end");
    expect(sql).toContain(`revoke all on function ${sig} from public;`);
    expect(sql).toContain(`revoke all on function ${sig} from anon, authenticated;`);
    expect(sql).toContain("security definer set search_path = public");
  });
});
