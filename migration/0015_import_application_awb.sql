BEGIN;

ALTER TABLE import_applications
  ADD COLUMN IF NOT EXISTS awb_no text;

COMMENT ON COLUMN import_applications.awb_no IS 'AWB（航空運送状番号）';

COMMIT;
