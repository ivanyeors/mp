-- rewrites existing rows: home page sections after Pick your Mpillow move down one place (live and draft position only)
-- Home page: the home fitting section, just below Pick your Mpillow
-- (.claude/PRD-home-visits, issue 03).
--
-- A built-in Landing section: its copy comes from code
-- (components/sections/landing/home-fitting-section.tsx), so the row's content is
-- empty. The page leaves it out while home visits are off in Settings →
-- Appointments, so the row can be added before the service opens. Every section
-- after Pick your Mpillow moves down one, live and draft positions alike.
--
-- Does nothing when the row already exists, or when there is no Pick your Mpillow
-- to place it after. An empty table is the case that matters: the page then
-- renders the code's seed layout (lib/landing-sections.ts), which already has this
-- section, and one row here would replace that whole layout.

do $$
declare
  pick_position integer;
begin
  if exists (select 1 from public.landing_sections where slug = 'home-fitting') then
    return;
  end if;

  select position into pick_position
  from public.landing_sections
  where section_type = 'pick_your_mpillow'
  order by position
  limit 1;

  if pick_position is null then
    return;
  end if;

  update public.landing_sections
  set position = position + 1,
      updated_at = now()
  where position > pick_position;

  update public.landing_sections
  set draft_position = draft_position + 1
  where draft_position is not null
    and draft_position > pick_position;

  insert into public.landing_sections (slug, section_type, position, visible, content)
  values ('home-fitting', 'home_fitting', pick_position + 1, true, '{}');
end $$;
