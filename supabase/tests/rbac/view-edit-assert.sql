-- PRD permissions-view-edit slice 02: after the View/Edit day-one migration,
-- run twice, against rbac_before (taken before it), rbac_after_one (after the
-- first run) and the keys view-edit-fixture.ts derives from the catalog.
do $$
declare
  r record;
  n int;
begin
  for r in
    select b.key, b.permissions as before, a.permissions as after,
           array(select unnest(a.permissions) except select unnest(b.permissions) order by 1) as added,
           array(select e.adds from rbac_expected_grant e
                  where not b.grants_all and e.holds = any (b.permissions)
                 except select unnest(b.permissions) order by 1) as expected
      from rbac_before b
      join admin_roles a using (key)
  loop
    assert r.after @> r.before, format('%s lost keys: before %s, after %s', r.key, r.before, r.after);
    assert r.added = r.expected, format('%s gained %s, expected %s', r.key, r.added, r.expected);
    assert cardinality(r.after) = cardinality(r.before) + cardinality(r.added),
      format('%s holds a key twice: %s', r.key, r.after);
  end loop;

  select count(*) into n from admin_roles
   where 'orders' = any (permissions) and not 'orders-refund' = any (permissions) and not grants_all;
  assert n = 0, 'every role holding orders can refund from Orders';
  select count(*) into n from admin_roles
   where 'returns' = any (permissions) and not 'returns-refund' = any (permissions) and not grants_all;
  assert n = 0, 'every role holding returns can refund from Returns';

  select count(*) into n from admin_roles
   where 'users' = any (permissions) and not permissions @> array['users-roles', 'users-roles-edit'] and not grants_all;
  assert n = 0, 'every role holding users gets the Roles tab row';
  select count(*) into n from admin_roles
   where 'inventory' = any (permissions) and not permissions @> array['configure', 'configure-edit'] and not grants_all;
  assert n = 0, 'every role holding inventory gets Configure and its Edit (owner decision 14)';

  select count(*) into n from rbac_before b join admin_roles a using (key)
   where array(select unnest(a.permissions) except select unnest(b.permissions))
         && array['users-staff-work', 'media', 'customers-edit', 'customer-fittings', 'customer-import', 'categories'];
  assert n = 0, 'no role gains Staff work, Media, or a key already stored where it applies';

  select count(*) into n from rbac_before b join admin_roles a using (key)
   join rbac_requires q on q.key = any (a.permissions) and not q.key = any (b.permissions)
   where not q.needs = any (a.permissions);
  assert n = 0, 'every key a role gains has what it requires';

  select count(*) into n from rbac_after_one o join admin_roles a using (key)
   where a.permissions is distinct from o.permissions or a.updated_at is distinct from o.updated_at;
  assert n = 0, 'a second run changes nothing';
end $$;

select format('%s gains %s', b.key,
              array_to_string(array(select unnest(a.permissions) except select unnest(b.permissions) order by 1), ', '))
  from rbac_before b
  join admin_roles a using (key)
 where b.key in ('fulfilment', 'manager', 'marketing', 'viewer')
 order by b.key;
select 'view/edit day-one keys ok';
