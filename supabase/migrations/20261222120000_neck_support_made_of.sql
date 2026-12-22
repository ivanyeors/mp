-- What a placed Neck support is made of (ADR 0075): the filling Item inside a
-- Cervical Neck Support, chosen by whoever places it. item_id stays what the
-- piece is; made_of_item_id is what it is filled with. null = not chosen, which
-- is how every existing row reads: nothing is backfilled here. Only a neck
-- support may carry one, and only a filling may be named; that rule needs both
-- Items' categories, so it is validatePillowPlacements' in
-- lib/spatial-fillings/core.ts. Bolster tables untouched: a neck support never
-- goes in an Mbolster. Additive and nullable, so older code keeps working.
--
-- Apply to live before a build that has it serves anyone, staged builds
-- included: pillowPlacementsToRows writes the column, so the hold and the
-- Result filling mix cannot save a pillow's placements without it.

alter table public.filling_template_placements
  add column if not exists made_of_item_id bigint null references public.items(id);

alter table public.result_filling_placements
  add column if not exists made_of_item_id bigint null references public.items(id);

create index if not exists idx_filling_template_placements_made_of
  on public.filling_template_placements (made_of_item_id) where made_of_item_id is not null;

create index if not exists idx_result_filling_placements_made_of
  on public.result_filling_placements (made_of_item_id) where made_of_item_id is not null;
