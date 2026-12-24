-- After 20261224110000_landing_home_fitting_section.sql, run twice.
do $$
declare
  got text;
begin
  select string_agg(slug || '@' || position, ' ' order by position) into got
  from public.landing_sections where position >= 4;
  if got is distinct from 'stories@4 pick-your-mpillow@5 home-fitting@6 neck-pains@7 why-choose@8 mbolster@9' then
    raise exception 'Home fitting is not just below Pick your Mpillow: %', got;
  end if;

  if (select section_type || ' ' || visible || ' ' || content::text from public.landing_sections where slug = 'home-fitting')
     is distinct from 'home_fitting true {}' then
    raise exception 'Home fitting row is not a visible built-in with empty content';
  end if;

  if (select draft_position from public.landing_sections where slug = 'mbolster') <> 8 then
    raise exception 'A draft position after Pick your Mpillow did not move down one';
  end if;
  if (select draft_position from public.landing_sections where slug = 'stories') <> 3 then
    raise exception 'A draft position before Pick your Mpillow moved';
  end if;
  if (select count(*) from public.landing_sections where draft_position is not null) <> 2 then
    raise exception 'A section with no draft move was given one';
  end if;
end $$;
select 'placement ok';
