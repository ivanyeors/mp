-- Recent proof of the email before the AI reads a Customer's own record
-- (PRD-chat-ai-replies slice 08, guardrail 19; ADR 0068; CONTEXT.md,
-- "Website chat").
--
-- support_chats.email_proven_at: when the person proved they hold the chat's
-- email, set once when the chat starts: now() for a start from a sign-in
-- session or a redeemed emailed code, null for a start from an earlier chat's
-- saved token (a showroom tablet or a shared browser). The reply job offers
-- the order, appointment, Return and points lookups only while it is within
-- the last 24 hours and the chat has a customer_id. Server-only like the rest
-- of the table (RLS on, no policy, no grant to anon or authenticated).
--
-- Safe to apply before the code deploys: a nullable column nothing reads yet.
-- Idempotent.

alter table public.support_chats
  add column if not exists email_proven_at timestamptz;

revoke all on table public.support_chats from anon, authenticated;
