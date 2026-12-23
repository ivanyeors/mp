-- What Staff may do to the ten recipes after
-- 20261222100000_material_chart_default_fillings.sql: an Insert order, a
-- nudge, a swapped pouch, another size to serve, another default, a new name.
-- scripts/check-material-chart-sql.sh applies the migration again on top.

create temporary table s_premium as select default_filling_template_id as id from pillow_products where size = 'S' and kind = 'premium';

update filling_template_placements set insert_order = 1
 where template_id = (select id from s_premium) and section = 'center' and sub_section = 'front';
update filling_template_placements set offset_y_mm = -12
 where template_id = (select id from s_premium) and section = 'center' and sub_section = 'back';
update filling_template_placements set item_id = (select id from items where name = '6D' and size = 'L')
 where template_id = (select id from s_premium) and section <> 'center' and sub_section = 'middle' and slot = 1;
insert into bom_template_keys (template_id, key) select id, 'M' from s_premium;
update pillow_products set default_filling_template_id = 53 where size = 'M' and kind = 'premium';
update bom_templates set name = 'House XS' where name = 'XS - basic - default';
