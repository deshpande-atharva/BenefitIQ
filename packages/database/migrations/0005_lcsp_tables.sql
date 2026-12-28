-- The look-up tables CMS publishes for employers: the premium of one silver plan per location, at
-- every age. One version holds one workbook. A published version never changes.
CREATE TABLE plan.lcsp_table_version (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source_file_id bigint NOT NULL REFERENCES plan.data_source_file,
  loader_version text NOT NULL,
  plan_year integer NOT NULL CHECK (plan_year BETWEEN 2020 AND 2100),
  -- The date of the rates, as the workbook states it.
  rates_as_of date NOT NULL,
  -- The day CMS last changed the file. It decides which version a plan year is locked to.
  source_published_on date NOT NULL,
  rows_read bigint NOT NULL CHECK (rows_read > 0),
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  CHECK ((status = 'PUBLISHED') = (published_at IS NOT NULL))
);
CREATE UNIQUE INDEX lcsp_table_version_published_content
  ON plan.lcsp_table_version (source_file_id, loader_version) WHERE status = 'PUBLISHED';

CREATE TABLE plan.lcsp_premium (
  lcsp_table_version_id bigint NOT NULL REFERENCES plan.lcsp_table_version,
  state_code text NOT NULL CHECK (state_code ~ '^[A-Z]{2}$'),
  county_fips text NOT NULL CHECK (county_fips ~ '^\d{5}$'),
  county_name text NOT NULL,
  -- OTHER covers the ZIP codes of the county that have no row of their own.
  zip_scope text NOT NULL CHECK (zip_scope IN ('ALL', 'OTHER', 'ONE')),
  zip_code text CHECK (zip_code ~ '^\d{5}$'),
  rating_area integer NOT NULL CHECK (rating_area > 0),
  plan_id text NOT NULL CHECK (plan_id ~ '^\d{5}[A-Z]{2}\d{7}$'),
  -- One premium per age band in the workbook's order: 0-14, 15 to 63, then 64 and over.
  monthly_cents bigint[] NOT NULL CHECK (
    array_ndims(monthly_cents) = 1 AND cardinality(monthly_cents) = 51
    AND array_position(monthly_cents, NULL) IS NULL AND 0 < ALL (monthly_cents)
  ),
  source_row bigint NOT NULL CHECK (source_row > 1),
  CHECK ((zip_scope = 'ONE') = (zip_code IS NOT NULL)),
  UNIQUE NULLS NOT DISTINCT (lcsp_table_version_id, county_fips, zip_code)
);

CREATE TABLE plan.lcsp_quarantine_row (
  lcsp_table_version_id bigint NOT NULL REFERENCES plan.lcsp_table_version,
  source_row bigint NOT NULL CHECK (source_row > 1),
  reason text NOT NULL,
  raw_row jsonb NOT NULL,
  PRIMARY KEY (lcsp_table_version_id, source_row)
);

CREATE FUNCTION plan.guard_published_lcsp_change() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF EXISTS (SELECT FROM plan.lcsp_table_version v
              WHERE v.id = OLD.lcsp_table_version_id AND v.status = 'PUBLISHED') THEN
    RAISE EXCEPTION 'Look-up table version % is published and immutable', OLD.lcsp_table_version_id
      USING ERRCODE = 'BQ001';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.lcsp_table_version_id <> OLD.lcsp_table_version_id THEN
    RAISE EXCEPTION 'Rows cannot move between look-up table versions' USING ERRCODE = 'BQ001';
  END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END $$;

CREATE FUNCTION plan.guard_published_lcsp_insert() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  -- The lock makes publishing wait for inserts in progress, and the reverse.
  PERFORM FROM plan.lcsp_table_version v
    WHERE v.id IN (SELECT lcsp_table_version_id FROM inserted) FOR SHARE;
  IF EXISTS (SELECT FROM plan.lcsp_table_version v
              WHERE v.id IN (SELECT lcsp_table_version_id FROM inserted)
                AND v.status = 'PUBLISHED') THEN
    RAISE EXCEPTION 'Rows cannot be added to a published look-up table version'
      USING ERRCODE = 'BQ001';
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER guard_dataset_version BEFORE INSERT OR UPDATE OR DELETE ON plan.lcsp_table_version
  FOR EACH ROW EXECUTE FUNCTION plan.guard_dataset_version();
CREATE TRIGGER guard_truncate BEFORE TRUNCATE ON plan.lcsp_table_version
  FOR EACH STATEMENT EXECUTE FUNCTION plan.reject_change();

DO $$
DECLARE
  child text;
BEGIN
  FOREACH child IN ARRAY ARRAY['lcsp_premium', 'lcsp_quarantine_row'] LOOP
    EXECUTE format('CREATE TRIGGER guard_change BEFORE UPDATE OR DELETE ON plan.%I
      FOR EACH ROW EXECUTE FUNCTION plan.guard_published_lcsp_change()', child);
    EXECUTE format('CREATE TRIGGER guard_insert AFTER INSERT ON plan.%I
      REFERENCING NEW TABLE AS inserted
      FOR EACH STATEMENT EXECUTE FUNCTION plan.guard_published_lcsp_insert()', child);
    EXECUTE format('CREATE TRIGGER guard_truncate BEFORE TRUNCATE ON plan.%I
      FOR EACH STATEMENT EXECUTE FUNCTION plan.reject_change()', child);
  END LOOP;
END $$;

GRANT SELECT, INSERT ON plan.lcsp_table_version, plan.lcsp_premium, plan.lcsp_quarantine_row
  TO benefitiq_importer;
GRANT UPDATE (status) ON plan.lcsp_table_version TO benefitiq_importer;

CREATE VIEW plan.published_lcsp_table_version WITH (security_barrier) AS
  SELECT v.id AS lcsp_table_version_id, v.plan_year, v.rates_as_of, v.source_published_on,
         v.published_at, f.source_url, f.content_sha256
    FROM plan.lcsp_table_version v JOIN plan.data_source_file f ON f.id = v.source_file_id
   WHERE v.status = 'PUBLISHED';
CREATE VIEW plan.published_lcsp_premium WITH (security_barrier) AS
  SELECT t.* FROM plan.lcsp_premium t
   WHERE EXISTS (SELECT FROM plan.lcsp_table_version v
                  WHERE v.id = t.lcsp_table_version_id AND v.status = 'PUBLISHED');
GRANT SELECT ON plan.published_lcsp_table_version, plan.published_lcsp_premium TO benefitiq_app;
