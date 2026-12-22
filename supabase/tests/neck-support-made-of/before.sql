-- Rows from before the migration: a Filling Template and a Result, each holding
-- a neck support and a loose filling. Written just before
-- 20261222120000_neck_support_made_of.sql runs.
-- Throwaway local Postgres only; never run against a real project.
insert into public.items (id, name, category, size) values
  (900060, '6D+', 'filling', 'S'),
  (900062, 'Cervical Neck Support', 'accessories', 'M');
insert into public.bom_templates (id, key, name, kind, role) values (900001, 'made-of-test', 'Made of test', 'pillow', 'filling');
insert into public.filling_template_placements (template_id, section, sub_section, slot, item_id) values
  (900001, 'center', 'middle', 1, 900062),
  (900001, 'left', 'front', 1, 900060);
insert into public.mp_config_responses (id) values ('90000000-0000-4000-8000-000000000001');
insert into public.result_filling_placements (result_id, section, sub_section, slot, item_id) values
  ('90000000-0000-4000-8000-000000000001', 'center', 'middle', 1, 900062),
  ('90000000-0000-4000-8000-000000000001', 'left', 'front', 1, 900060);
