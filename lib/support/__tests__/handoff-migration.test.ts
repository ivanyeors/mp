import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const MIGRATION = "supabase/migrations/20261218090000_support_chat_handoff.sql";
const sql = readFileSync(MIGRATION, "utf8").replace(/--[^\n]*/g, "").replace(/\s+/g, " ").toLowerCase();

describe("the Handoff notice migration (read from the file)", () => {
  it("adds the notice columns, idempotently", () => {
    for (const col of ["handoff_summary text", "handoff_telegram_message_id bigint", "handoff_posted_at timestamptz", "handoff_notice_claimed_at timestamptz", "handoff_reminded_at timestamptz"]) {
      expect(sql).toContain(`add column if not exists ${col}`);
    }
  });

  it("bounds the summary and keeps one chat per notice id", () => {
    expect(sql).toContain("check (handoff_summary is null or char_length(handoff_summary) <= 600)");
    expect(sql).toContain(
      "create unique index if not exists support_chats_handoff_telegram_message_id_key on public.support_chats (handoff_telegram_message_id) where handoff_telegram_message_id is not null;",
    );
  });

  it("is safe to apply before the code: no data change, no grant, RLS untouched", () => {
    expect(sql).not.toMatch(/\b(drop table|drop column|delete from|truncate|update public\.|insert into|grant|disable row level security|create policy)\b/);
  });
});
