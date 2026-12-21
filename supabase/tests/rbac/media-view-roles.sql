-- Rows the View/Edit fixture lacks for the Media View migration (PRD
-- permissions-view-edit slice 08): Admin storing Inventory (grants_all, so
-- skipped) and a role holding Configure without Inventory or Media. Fulfilment
-- (Inventory and Configure, no Media) and Manager (already holds Media) come
-- from view-edit-roles.sql. Used by scripts/check-rbac-migrations.sh only.

update admin_roles set permissions = permissions || array['inventory'] where key = 'admin';

insert into admin_roles (key, name, permissions)
values ('fixture-configure-only', 'Fixture configure only', array['configure', 'configure-edit']);
