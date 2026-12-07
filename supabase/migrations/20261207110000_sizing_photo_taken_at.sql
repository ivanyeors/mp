-- When a Sizing photo was taken and when it was uploaded (CONTEXT.md — **Sizing photo**).
-- Staff review the photos on the Result detail page beside the measurements, and need
-- to tell a photo taken for this fitting from an old one picked out of the gallery.
--
--   taken_at     when the camera took it: the photo's own EXIF capture time, read in
--                the customer's browser before the photo is shrunk (which drops it,
--                lib/images/photo-taken-at.ts). Null when the photo didn't carry one
--                (a screenshot, a file with its metadata stripped, a camera that
--                doesn't record it) or the time was implausible. The customer's device
--                reports it, so it is evidence for Staff, not proof.
--   uploaded_at  when this photo reached the server. updated_at can't say: the move
--                to Google Drive and the submit re-check both update the row, and
--                created_at stays at the first photo when the customer retakes one.
--
-- Rows from before stay null in both: their photos were already re-encoded without
-- EXIF, and nothing recorded which upload a row's created_at belongs to. The default is
-- set after the column exists, so it fills new rows only.

alter table public.mp_config_response_photos
  add column if not exists taken_at    timestamptz,
  add column if not exists uploaded_at timestamptz;

alter table public.mp_config_response_photos
  alter column uploaded_at set default now();
