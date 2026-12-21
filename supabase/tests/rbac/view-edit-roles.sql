-- The custom roles live on 2026-11-22: fulfilment, manager and viewer as the
-- 2026-10-04 seed and the later data migrations left them (customers-edit,
-- showroom and shopify-link retired, customer-fittings), and marketing as the
-- product tests model it. Their live rows are not in the repository: re-read
-- them before applying. Used by scripts/check-rbac-migrations.sh only.

update admin_roles set permissions = array[
  'products', 'categories', 'configure', 'rules-engine', 'customers', 'results',
  'appointments', 'orders', 'returns', 'discounts', 'shipping', 'inventory',
  'costings', 'analytics', 'page-builder', 'partners',
  'partner-applications', 'partner-commissions', 'blogs', 'faq', 'forms',
  'media', 'customers-edit', 'customer-fittings'
] where key = 'manager';

update admin_roles set permissions = array[
  'orders', 'returns', 'results', 'appointments', 'customers', 'inventory',
  'configure', 'customers-edit', 'customer-fittings'
] where key = 'fulfilment';

update admin_roles set permissions = array['orders', 'returns', 'analytics'] where key = 'viewer';

insert into admin_roles (key, name, permissions)
values ('marketing', 'Marketing', array['products', 'categories', 'media', 'page-builder', 'blogs']);

-- Rows live data does not have: Admin storing a key (live grants_all roles
-- store none), a role that already holds some of the new keys and sees
-- Customers without changing them, and one with none.
update admin_roles set permissions = array['orders', 'users'] where key = 'admin';

insert into admin_roles (key, name, permissions) values
  ('fixture-partial', 'Fixture partial',
   array['orders', 'orders-edit', 'users', 'users-roles', 'products', 'media', 'media-edit', 'customers']),
  ('fixture-empty', 'Fixture empty', '{}');
