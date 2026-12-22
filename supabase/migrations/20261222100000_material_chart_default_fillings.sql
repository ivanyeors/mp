-- rewrites existing rows: the "L - basic - default" and "XL - basic - default" recipes and the ten pillow cards' default template, asked for by the owner 2026-12-22
--
-- The Default Filling Template of all ten Mpillow cards (XS to XL, basic and
-- premium), from the owner's "Mpillow Configuration Material Chart"
-- (2026-12-22). Data only.
--
-- 1. Four new filling items, no stock: 6D Home (S), 6D+ Home (S) and
--    6D Chamfer (L), each an alteration of the plain pouch of its size and
--    priced like it, and 7D (XL), made from nothing and not yet priced.
-- 2. Ten Filling Templates, `{size} - {tier} - default` (ADR 0003), each
--    serving its own size only (ADR 0018). L and XL basic existed: their
--    recipe is replaced in place. A Filling Template the app creates has no
--    flat bom_template_lines, only placements, so these have none either.
-- 3. Each card's default points at its template. Every other template, and
--    every Result, is left alone.
--
-- $chart$ below is the only copy of the counts and the layout:
-- lib/filling-templates/material-chart.check.ts reads it from here and runs
-- the fit model over it. In it:
--   counts  the owner's chart, pieces per pillow. Premium also holds one
--           Cervical Neck Support of its size (the XL pillow the L one);
--           basic never does.
--   sides   laid out in left AND right, so the two are always identical.
--   center  the center Section.
-- A sub-section lists its pieces top Layer first, one piece per Layer.
-- "6D Fold S" is the item named "6D Fold", size S.
--
-- Applying it again never resets Staff's work. It writes all ten templates or
-- nothing, so the eight it creates (all but L and XL basic) say whether it has
-- run: at least five of them there, by name and size, and it raises a notice
-- and returns before writing anything, whatever Staff changed since; up to
-- three may have been renamed, deleted or moved to another size. One to four
-- there is neither state, so it stops for someone to look. None there is the
-- first run.
--
-- It stops, changing nothing, when an item, card or template it needs is
-- missing or found twice, and does nothing on a database with none of the
-- items (a fresh one: the catalogue was named in the Admin Panel, not by a
-- migration).
do $migration$
declare
  chart constant jsonb := $chart$
{
  "newItems": [
    { "name": "6D Home",    "size": "S",  "alteration": "Home",    "base": "6D" },
    { "name": "6D+ Home",   "size": "S",  "alteration": "Home",    "base": "6D+" },
    { "name": "6D Chamfer", "size": "L",  "alteration": "Chamfer", "base": "6D" },
    { "name": "7D",         "size": "XL", "alteration": null,      "base": null }
  ],
  "recipes": [
    {
      "size": "XS", "tier": "premium",
      "counts": { "6D Fold S": 1, "6D Home S": 1, "6D+ Home S": 1, "6D S": 2, "6D+ S": 2, "6D M": 2,
                  "Cervical Neck Support XS": 1 },
      "sides":  { "middle": ["6D M", "6D+ S"],
                  "back":   ["6D S"] },
      "center": { "front":  ["6D Home S"],
                  "middle": ["6D Fold S", "Cervical Neck Support XS"],
                  "back":   ["6D+ Home S"] }
    },
    {
      "size": "S", "tier": "premium",
      "counts": { "6D Corner S": 2, "6D Fold S": 2, "6D Home S": 1, "6D S": 2, "6D+ S": 2, "6D M": 1, "6D+ L": 2,
                  "Cervical Neck Support S": 1 },
      "sides":  { "middle": ["6D+ L", "6D+ S", "6D S"],
                  "back":   ["6D Corner S", "6D Fold S"] },
      "center": { "front":  ["6D Home S"],
                  "middle": ["Cervical Neck Support S"],
                  "back":   ["6D M"] }
    },
    {
      "size": "M", "tier": "premium",
      "counts": { "6D Corner S": 2, "6D Fold S": 2, "6D Home S": 1, "6D S": 3, "6D+ S": 3, "6D M": 1,
                  "6D Chamfer L": 2, "6D+ L": 2, "Cervical Neck Support M": 1 },
      "sides":  { "middle": ["6D+ L", "6D Chamfer L", "6D+ S", "6D S"],
                  "back":   ["6D Corner S", "6D Fold S"] },
      "center": { "front":  ["6D Home S"],
                  "middle": ["6D S", "Cervical Neck Support M"],
                  "back":   ["6D+ S", "6D M"] }
    },
    {
      "size": "L", "tier": "premium",
      "counts": { "6D Corner S": 2, "6D+ Home S": 1, "6D S": 3, "6D+ S": 3, "6D M": 3, "6D Chamfer L": 2,
                  "6D+ L": 4, "Cervical Neck Support L": 1 },
      "sides":  { "middle": ["6D+ L", "6D+ L", "6D Chamfer L", "6D M"],
                  "back":   ["6D Corner S", "6D+ S", "6D S"] },
      "center": { "front":  ["6D+ Home S"],
                  "middle": ["6D S", "Cervical Neck Support L"],
                  "back":   ["6D+ S", "6D M"] }
    },
    {
      "size": "XL", "tier": "premium",
      "counts": { "6D Corner S": 2, "6D+ Home S": 1, "6D S": 3, "6D+ S": 5, "6D M": 1, "6D Chamfer L": 2,
                  "6D+ L": 4, "7D L": 4, "Cervical Neck Support L": 1 },
      "sides":  { "middle": ["6D+ L", "6D+ L", "6D Chamfer L", "7D L", "7D L"],
                  "back":   ["6D Corner S", "6D+ S", "6D+ S", "6D S"] },
      "center": { "front":  ["6D+ Home S"],
                  "middle": ["6D S", "Cervical Neck Support L"],
                  "back":   ["6D+ S", "6D M"] }
    },
    {
      "size": "XS", "tier": "basic",
      "counts": { "6D Home S": 1, "6D S": 2, "6D M": 4 },
      "sides":  { "middle": ["6D M", "6D M"],
                  "back":   ["6D S"] },
      "center": { "middle": ["6D Home S"] }
    },
    {
      "size": "S", "tier": "basic",
      "counts": { "6D Fold S": 1, "6D Home S": 1, "6D S": 2, "6D L": 2, "6D+ L": 2 },
      "sides":  { "middle": ["6D+ L", "6D L"],
                  "back":   ["6D S"] },
      "center": { "middle": ["6D Home S", "6D Fold S"] }
    },
    {
      "size": "M", "tier": "basic",
      "counts": { "6D Fold S": 1, "6D Home S": 1, "6D S": 2, "6D M": 1, "6D L": 6 },
      "sides":  { "middle": ["6D L", "6D L", "6D L"],
                  "back":   ["6D S"] },
      "center": { "front":  ["6D Home S"],
                  "middle": ["6D Fold S", "6D M"] }
    },
    {
      "size": "L", "tier": "basic",
      "counts": { "6D Fold S": 1, "6D+ Home S": 1, "6D+ S": 1, "6D M": 1, "6D+ L": 2, "7D XL": 4 },
      "sides":  { "middle": ["7D XL", "7D XL"],
                  "back":   ["6D+ L"] },
      "center": { "front":  ["6D+ Home S"],
                  "middle": ["6D Fold S", "6D M"],
                  "back":   ["6D+ S"] }
    },
    {
      "size": "XL", "tier": "basic",
      "counts": { "6D Fold S": 1, "6D+ Home S": 1, "6D M": 1, "6D L": 4, "7D XL": 6 },
      "sides":  { "middle": ["6D L", "7D XL", "7D XL", "7D XL"],
                  "back":   ["6D L"] },
      "center": { "front":  ["6D+ Home S"],
                  "middle": ["6D Fold S", "6D M"] }
    }
  ]
}
$chart$;
  r        record;
  v_ids    bigint[];
  v_id     bigint;
  v_base   bigint;
  v_card   bigint;
  v_size   text;
  v_name   text;
  v_diff   text;
  v_made   int;
begin
  -- Every item the chart names, as (label, category, name, size).
  drop table if exists pg_temp._chart_item;
  create temporary table _chart_item on commit drop as
  select l.label,
         regexp_replace(l.label, '\s\S+$', '')                                              as name,
         substring(l.label from '\S+$')                                                     as size,
         case when l.label like 'Cervical Neck Support %' then 'accessories' else 'filling' end as category,
         exists (select 1 from jsonb_array_elements(chart->'newItems') n
                  where (n->>'name') || ' ' || (n->>'size') = l.label)                        as is_new,
         null::bigint                                                                       as item_id
    from (select distinct k as label
            from jsonb_array_elements(chart->'recipes') rec, jsonb_object_keys(rec->'counts') k) l;

  if not exists (select 1 from _chart_item c join items i
                   on i.category = c.category and i.name = c.name and i.size = c.size
                  where not c.is_new) then
    raise warning 'material chart: none of its items are in Inventory, so nothing was set up';
    return;
  end if;

  select count(*) into v_made
    from jsonb_array_elements(chart->'recipes') rec
   where not (rec->>'tier' = 'basic' and rec->>'size' in ('L', 'XL'))
     and exists (select 1 from bom_templates t
                  where t.kind = 'pillow' and t.role = 'filling'
                    and t.name = (rec->>'size') || ' - ' || (rec->>'tier') || ' - default'
                    and (t.key = rec->>'size'
                         or exists (select 1 from bom_template_keys k where k.template_id = t.id and k.key = rec->>'size')));
  if v_made >= 5 then
    raise notice 'material chart: already applied, nothing changed';
    return;
  elsif v_made > 0 then
    raise exception 'material chart: % of the 8 Filling Templates this makes are already there, so it is neither applied nor not; rename them first', v_made;
  end if;

  -- 1. The four new items.
  for r in select n->>'name' as name, n->>'size' as size, n->>'alteration' as alteration, n->>'base' as base
             from jsonb_array_elements(chart->'newItems') n loop
    v_base := null;
    if r.base is not null then
      select array_agg(id) into v_ids from items
       where category = 'filling' and name = r.base and size = r.size and is_active;
      if coalesce(cardinality(v_ids), 0) <> 1 then
        raise exception 'material chart: expected one active filling "%" size %, found %', r.base, r.size, coalesce(cardinality(v_ids), 0);
      end if;
      v_base := v_ids[1];
    end if;

    select array_agg(id) into v_ids from items where category = 'filling' and name = r.name and size = r.size;
    if v_ids is null then
      insert into items (category, name, size, alteration_of_item_id, alteration_name)
      values ('filling', r.name, r.size, v_base, r.alteration)
      returning id into v_id;
    else
      select id into v_id from items
       where id = any(v_ids) and is_active and alteration_of_item_id is not distinct from v_base;
      if v_id is null then
        raise exception 'material chart: filling "%" size % is already in Inventory, but deleted or made from another filling', r.name, r.size;
      end if;
    end if;
    insert into item_prices (item_id, cost_price, msrp, currency, compare_at_price)
    select v_id, cost_price, msrp, currency, compare_at_price from item_prices where item_id = v_base
    on conflict (item_id) do nothing;
  end loop;

  -- Resolve every item to exactly one active row.
  for r in select * from _chart_item loop
    select array_agg(id) into v_ids from items
     where category = r.category and name = r.name and size = r.size and is_active;
    if coalesce(cardinality(v_ids), 0) <> 1 then
      raise exception 'material chart: expected one active % item "%" size %, found %', r.category, r.name, r.size, coalesce(cardinality(v_ids), 0);
    end if;
    update _chart_item set item_id = v_ids[1] where label = r.label;
  end loop;

  -- The recipes as placement rows. A cell of one Layer stores no row_index.
  drop table if exists pg_temp._chart_placement;
  create temporary table _chart_placement on commit drop as
  select rec->>'size' as size, rec->>'tier' as tier, s.section, cell.key as sub_section,
         piece.n::int as slot, c.item_id,
         case when jsonb_array_length(cell.value) > 1 then piece.n::int - 1 end as row_index
    from jsonb_array_elements(chart->'recipes') rec
   cross join (values ('left', 'sides'), ('center', 'center'), ('right', 'sides')) s(section, part)
   cross join lateral jsonb_each(rec->(s.part)) cell
   cross join lateral jsonb_array_elements_text(cell.value) with ordinality piece(label, n)
    left join _chart_item c on c.label = piece.label;

  -- The layout holds exactly the chart's pieces.
  select string_agg(format('%s %s %s: chart %s, layout %s', size, tier, item_id, want, got), '; ') into v_diff
    from (select rec->>'size' as size, rec->>'tier' as tier, c.item_id, k.value::int as want
            from jsonb_array_elements(chart->'recipes') rec, jsonb_each_text(rec->'counts') k
            join _chart_item c on c.label = k.key) w
    full join (select size, tier, item_id, count(*)::int as got from _chart_placement group by 1, 2, 3) g
      using (size, tier, item_id)
   where want is distinct from got;
  if v_diff is not null then
    raise exception 'material chart: the layout does not hold the chart''s pieces: %', v_diff;
  end if;

  -- 2 and 3. The ten templates and the cards' defaults.
  for r in select rec->>'size' as size, rec->>'tier' as tier from jsonb_array_elements(chart->'recipes') rec loop
    v_size := r.size;
    v_name := r.size || ' - ' || r.tier || ' - default';

    select array_agg(id) into v_ids from pillow_products where size = r.size and kind = r.tier and is_active;
    if coalesce(cardinality(v_ids), 0) <> 1 then
      raise exception 'material chart: expected one active % % product card, found %', r.size, r.tier, coalesce(cardinality(v_ids), 0);
    end if;
    v_card := v_ids[1];

    select array_agg(t.id) into v_ids from bom_templates t
     where t.kind = 'pillow' and t.role = 'filling' and t.name = v_name
       and (t.key = v_size or exists (select 1 from bom_template_keys k where k.template_id = t.id and k.key = v_size));
    if cardinality(v_ids) > 1 then
      raise exception 'material chart: "%" names more than one Filling Template', v_name;
    end if;
    v_id := v_ids[1];
    if v_id is null then
      insert into bom_templates (kind, key, name, role, is_active)
      values ('pillow', v_size, v_name, 'filling', true) returning id into v_id;
    end if;

    delete from filling_template_placements where template_id = v_id;
    insert into filling_template_placements (template_id, section, sub_section, slot, item_id, row_index)
    select v_id, section, sub_section, slot, item_id, row_index
      from _chart_placement where size = r.size and tier = r.tier;
    -- Stamps updated_at, as a save in the Admin Panel does.
    update bom_templates set key = v_size, is_active = true where id = v_id;
    delete from bom_template_lines where template_id = v_id;
    insert into bom_template_keys (template_id, key) values (v_id, v_size) on conflict do nothing;
    delete from bom_template_keys where template_id = v_id and key <> v_size;
    update pillow_products set default_filling_template_id = v_id
     where id = v_card and default_filling_template_id is distinct from v_id;
  end loop;

  -- What was written, read back: each card's default holds the chart's pieces.
  select string_agg(format('%s %s %s: chart %s, saved %s', size, tier, item_id, want, got), '; ') into v_diff
    from (select rec->>'size' as size, rec->>'tier' as tier, c.item_id, k.value::int as want
            from jsonb_array_elements(chart->'recipes') rec, jsonb_each_text(rec->'counts') k
            join _chart_item c on c.label = k.key) w
    full join (select p.size, p.kind as tier, f.item_id, count(*)::int as got
                 from pillow_products p join filling_template_placements f on f.template_id = p.default_filling_template_id
                where p.is_active group by 1, 2, 3) g
      using (size, tier, item_id)
   where want is distinct from got;
  if v_diff is not null then
    raise exception 'material chart: a default does not hold the chart''s pieces: %', v_diff;
  end if;
end
$migration$;
