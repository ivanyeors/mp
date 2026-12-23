-- What 20261222100000_material_chart_default_fillings.sql leaves behind on
-- fixture.sql. The expected pieces come from the migration's own $chart$
-- block, passed in as :chart. Prints `material chart sql ok`.

create temporary table chart as select :'chart'::jsonb as c;

do $$
declare v text; n int;
begin
  -- Four new items, no stock, each from the right filling and priced like it.
  select string_agg(concat_ws(' ', i.name, i.size, 'from', coalesce(b.name || ' ' || b.size, 'nothing'), coalesce(i.alteration_name, '-'),
                              coalesce(p.msrp || '/' || p.cost_price, 'no price'), i.is_active, coalesce(s.on_hand, 0)), '; ' order by i.name, i.size)
    into v
    from items i left join items b on b.id = i.alteration_of_item_id left join item_prices p on p.item_id = i.id
    left join inventory_balances s on s.item_id = i.id
   where i.id > 200;
  assert v = '6D Chamfer L from 6D L Chamfer 14.00/2.30 t 0; 6D Home S from 6D S Home 10.00/1.60 t 0; '
          || '6D+ Home S from 6D+ S Home 10.00/1.60 t 0; 7D XL from nothing - no price t 0', v;

  -- Ten cards, ten templates, each `{size} - {tier} - default` for its size alone.
  select count(distinct t.id) into n
    from pillow_products p join bom_templates t on t.id = p.default_filling_template_id
   where t.name = p.size || ' - ' || p.kind || ' - default' and t.kind = 'pillow' and t.role = 'filling' and t.is_active
     and t.key = p.size and array(select key from bom_template_keys k where k.template_id = t.id) = array[p.size]
     and not exists (select 1 from bom_template_lines l where l.template_id = t.id);
  assert n = 10, format('%s of 10 defaults are in place', n);
  assert (select count(*) = 14 from bom_templates), 'eight templates made, none twice';
  assert (select default_filling_template_id from pillow_products where size = 'L' and kind = 'basic') = 55
     and (select default_filling_template_id from pillow_products where size = 'XL' and kind = 'basic') = 61,
    'the L and XL basic templates are rewritten in place';

  -- Exact pack lists.
  select string_agg(format('%s %s %s: want %s, got %s', size, tier, label, want, got), '; ') into v
    from (select r->>'size' as size, r->>'tier' as tier, k.key as label, k.value::bigint as want
            from chart, jsonb_array_elements(c->'recipes') r, jsonb_each_text(r->'counts') k) w
    full join (select p.size, p.kind as tier, i.name || ' ' || i.size as label, count(*) as got
                 from pillow_products p join filling_template_placements f on f.template_id = p.default_filling_template_id
                 join items i on i.id = f.item_id and i.is_active group by 1, 2, 3) g using (size, tier, label)
   where want is distinct from got;
  assert v is null, v;

  -- The Layers, two recipes in full: section, sub-section, slot, item, row_index.
  select string_agg(format('%s %s %s %s: want %s, got %s', card, section, sub_section, slot, want, got), '; ') into v
    from (select card, s.section, w.sub_section, w.slot, w.item || ' @' || coalesce(w.layer::text, 'null') as want
            from (values
              ('M premium', 'side',   'middle', 1, '6D+ L',                   0),
              ('M premium', 'side',   'middle', 2, '6D Chamfer L',            1),
              ('M premium', 'side',   'middle', 3, '6D+ S',                   2),
              ('M premium', 'side',   'middle', 4, '6D S',                    3),
              ('M premium', 'side',   'back',   1, '6D Corner S',             0),
              ('M premium', 'side',   'back',   2, '6D Fold S',               1),
              ('M premium', 'center', 'front',  1, '6D Home S',               null),
              ('M premium', 'center', 'middle', 1, '6D S',                    0),
              ('M premium', 'center', 'middle', 2, 'Cervical Neck Support M', 1),
              ('M premium', 'center', 'back',   1, '6D+ S',                   0),
              ('M premium', 'center', 'back',   2, '6D M',                    1),
              ('S basic',   'side',   'middle', 1, '6D+ L',                   0),
              ('S basic',   'side',   'middle', 2, '6D L',                    1),
              ('S basic',   'side',   'back',   1, '6D S',                    null),
              ('S basic',   'center', 'middle', 1, '6D Home S',               0),
              ('S basic',   'center', 'middle', 2, '6D Fold S',               1)
            ) w(card, part, sub_section, slot, item, layer)
            join (values ('left', 'side'), ('right', 'side'), ('center', 'center')) s(section, part) using (part)) x
    full join (select p.size || ' ' || p.kind as card, f.section, f.sub_section, f.slot,
                      i.name || ' ' || i.size || ' @' || coalesce(f.row_index::text, 'null') as got
                 from pillow_products p join filling_template_placements f on f.template_id = p.default_filling_template_id
                 join items i on i.id = f.item_id
                where (p.size, p.kind) in (('M', 'premium'), ('S', 'basic'))) y using (card, section, sub_section, slot)
   where want is distinct from got;
  assert v is null, 'Layers: ' || v;

  -- And the rule for all ten: slot n of a cell is the nth piece the chart lists
  -- there, one Layer down each time, and a cell of one Layer has no row_index.
  select string_agg(concat_ws(' ', card, section, sub_section, slot, label, '@' || coalesce(row_index::text, 'null')), '; ') into v
    from (select p.size || ' ' || p.kind as card, f.section, f.sub_section, f.slot, i.name || ' ' || i.size as label, f.row_index,
                 count(*) over (partition by p.id, f.section, f.sub_section) as in_cell,
                 (select r->(case f.section when 'center' then 'center' else 'sides' end)->f.sub_section
                    from chart, jsonb_array_elements(c->'recipes') r where r->>'size' = p.size and r->>'tier' = p.kind) as listed
            from pillow_products p join filling_template_placements f on f.template_id = p.default_filling_template_id
            join items i on i.id = f.item_id) q
   where label is distinct from listed->>(slot - 1)
      or in_cell is distinct from jsonb_array_length(listed)
      or row_index is distinct from case when in_cell > 1 then slot - 1 end;
  assert v is null, 'Layers against the chart: ' || v;

  -- Left and right hold the same rows; no insert order, no nudges.
  assert not exists (
    select 1 from pillow_products p join filling_template_placements f on f.template_id = p.default_filling_template_id
     where f.section <> 'center'
     group by p.id, f.sub_section, f.slot, f.item_id, f.row_index having count(*) <> 2), 'left and right differ';
  assert not exists (
    select 1 from pillow_products p join filling_template_placements f on f.template_id = p.default_filling_template_id
     where f.insert_order is not null or f.offset_x_mm is not null or f.offset_y_mm is not null), 'an insert order or nudge';
end $$;

select 'material chart sql ok';
