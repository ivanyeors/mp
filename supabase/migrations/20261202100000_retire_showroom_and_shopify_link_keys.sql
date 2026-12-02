-- The Showroom model and Shopify link pages are removed, and their catalog
-- keys `showroom` and `shopify-link` with them (lib/auth/permissions.ts).
--
-- Unknown keys are ignored on read, so a role that still stores one grants
-- nothing by it. This takes them out of every role that holds one, so the
-- stored sets match the catalog again. Owner and Admin are `grants_all` and
-- store no keys.
--
-- The update fires trg_admin_roles_telegram_resync; neither key is a Telegram
-- action, so effective actions are unchanged.

update admin_roles
   set permissions = array_remove(array_remove(permissions, 'showroom'), 'shopify-link')
 where permissions && array['showroom', 'shopify-link'];
