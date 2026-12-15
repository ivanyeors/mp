-- A Staff link from before Sleepers, written once the customer_pillows
-- migrations have run and before the Sleepers migration does.
insert into public.bom_templates (id, name) values (57, 'Type-12');
insert into public.customer_pillows (customer_id, pillow_size, filling_template_id, linked_at)
values ('c0000000-0000-4000-8000-000000000001', 'L', 57, '2026-11-01T00:00:00Z');
