-- rewrites existing rows: admin_roles.permissions of every custom role gains the Edit, tab row and Refund money keys of the pages it holds, adding only (owner, PRD permissions-view-edit decisions 5, 9 and 14)
--
-- Live roles this expects (read 2026-11-22). Re-read them before applying; if any differs, stop and ask.
--   admin, owner: grants_all, skipped.
--   fulfilment (0 active members), manager (1), marketing (1), viewer (0): custom, each gains keys.

with grant_map (holds, adds) as (
  values
    ('api-configs', array['api-configs-edit']),
    ('appointments', array['appointments-edit']),
    ('users', array['users-edit', 'users-roles', 'users-roles-edit']),
    ('results', array['results-edit']),
    ('orders', array['orders-edit', 'orders-refund']),
    ('returns', array['returns-edit', 'returns-refund']),
    ('campaigns', array['campaigns-edit', 'campaigns-send']),
    ('email-templates', array['email-templates-edit']),
    ('inventory', array['configure', 'configure-edit', 'inventory-edit']),
    ('costings', array['costings-edit']),
    ('products', array['products-edit']),
    ('configure', array['configure-edit']),
    ('rules-engine', array['rules-engine-edit']),
    ('discounts', array['discounts-edit']),
    ('shipping', array['shipping-couriers', 'shipping-couriers-edit', 'shipping-edit']),
    ('page-builder', array['page-builder-edit']),
    ('partners', array['partners-edit']),
    ('partner-applications', array['partner-applications-edit']),
    ('partner-commissions', array['partner-commissions-edit']),
    ('blogs', array['blogs-edit']),
    ('faq', array['faq-edit']),
    ('forms', array['forms-edit']),
    ('media', array['media-edit']),
    ('analytics', array['analytics-edit']),
    ('company', array['company-edit']),
    ('company-assets', array['company-assets-edit'])
),
missing as (
  select r.id, array_agg(distinct a.key order by a.key) as keys
    from admin_roles r
    join grant_map g on g.holds = any (r.permissions)
   cross join lateral unnest(g.adds) as a (key)
   where not r.grants_all
     and not a.key = any (r.permissions)
   group by r.id
)
update admin_roles r
   set permissions = r.permissions || m.keys
  from missing m
 where r.id = m.id;
