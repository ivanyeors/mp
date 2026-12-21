-- PRD permissions-view-edit slice 08: after the held-back Media View migration,
-- run twice, against rbac_before_media (taken before it) and
-- rbac_after_media_one (after the first run).
do $$
declare
  r record;
  n int;
begin
  for r in
    select b.key, b.permissions as before, a.permissions as after,
           array(select unnest(a.permissions) except select unnest(b.permissions) order by 1) as added,
           case when not b.grants_all
                 and b.permissions && array['inventory', 'configure']
                 and not 'media' = any (b.permissions)
                then array['media'] else '{}'::text[] end as expected
      from rbac_before_media b
      join admin_roles a using (key)
  loop
    assert r.after @> r.before, format('%s lost keys: before %s, after %s', r.key, r.before, r.after);
    assert r.added = r.expected, format('%s gained %s, expected %s', r.key, r.added, r.expected);
    assert cardinality(r.after) = cardinality(r.before) + cardinality(r.added),
      format('%s holds a key twice: %s', r.key, r.after);
  end loop;

  select count(*) into n from admin_roles
   where permissions && array['inventory', 'configure'] and not 'media' = any (permissions) and not grants_all;
  assert n = 0, 'every custom role holding inventory or configure holds media';

  select count(*) into n from rbac_before_media b join admin_roles a using (key)
   where 'media-edit' = any (a.permissions) and not 'media-edit' = any (b.permissions);
  assert n = 0, 'no role gains media-edit';

  select count(*) into n from rbac_after_media_one o join admin_roles a using (key)
   where a.permissions is distinct from o.permissions or a.updated_at is distinct from o.updated_at;
  assert n = 0, 'a second run changes nothing';
end $$;

select format('%s gains %s', b.key,
              array_to_string(array(select unnest(a.permissions) except select unnest(b.permissions) order by 1), ', '))
  from rbac_before_media b
  join admin_roles a using (key)
 where a.permissions is distinct from b.permissions
 order by b.key;
select 'media view for inventory and configure ok';
