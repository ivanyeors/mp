-- rewrites existing rows: admin_roles.permissions of every custom role holding inventory or configure gains media (View only), adding only (owner decision 13, 2026-12-21, PRD permissions-view-edit)
--
-- Apply only after the build with slice 08 is promoted. Before it, plain media
-- still allows Media and site-settings writes; after it, media is View only and
-- media-edit makes changes. This never grants media-edit.
--
-- Live roles this expects (as read 2026-11-22 for the day-one migration). Re-read them before applying; if any differs, stop and ask.
--   admin, owner: grants_all, skipped.
--   fulfilment (0 active members): holds inventory and configure without media, gains media.
--   manager: already holds media, unchanged.
--   marketing, viewer: hold neither, unchanged.

update admin_roles
   set permissions = permissions || array['media']
 where not grants_all
   and permissions && array['inventory', 'configure']
   and not 'media' = any (permissions);
