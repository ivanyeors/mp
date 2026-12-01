-- Company page (Analytics -> Company): what the founder has dealt with.
--
-- An agent's report lists drafts awaiting approval, and its panel lists the
-- files it put in Google Drive. Marking one done hides it from the report,
-- from "Files in Drive" and from "Drafts to approve"; undoing deletes the row.
--
-- ref is the Drive file id when the thing is a Drive file, so a file and the
-- draft line that links to it are one row. For a Gmail draft it is the link
-- the agent gave; for a draft with no link, "<agent id>:<title, lower case>".
-- Written by setCompanyDone (app/[lang]/settings/analytics/company/actions.ts)
-- and read by loadDone (lib/company/done.ts), both through the service role.

create table if not exists company_done_items (
  ref text primary key check (char_length(ref) between 1 and 1000),
  agent text not null,
  done_at timestamptz not null default now(),
  done_by text
);

-- Server-only table: RLS on with no policies, and no grants to client roles
-- (same shape as seo_url_inspections).
alter table company_done_items enable row level security;
revoke all on public.company_done_items from anon, authenticated;
