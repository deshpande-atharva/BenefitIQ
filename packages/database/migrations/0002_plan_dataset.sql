CREATE TABLE plan.data_source_file (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  source_url text NOT NULL,
  final_url text NOT NULL,
  archive_sha256 text NOT NULL CHECK (archive_sha256 ~ '^[0-9a-f]{64}$'),
  archive_bytes bigint NOT NULL CHECK (archive_bytes > 0),
  content_sha256 text NOT NULL UNIQUE CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
  content_bytes bigint NOT NULL CHECK (content_bytes > 0),
  etag text,
  last_modified text,
  source_updated_on date,
  retrieved_at timestamptz NOT NULL
);

CREATE TABLE plan.import_run (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  status text NOT NULL DEFAULT 'RUNNING'
    CHECK (status IN ('RUNNING', 'PUBLISHED', 'UNCHANGED', 'VALIDATION_FAILED', 'FAILED')),
  counts jsonb NOT NULL DEFAULT '{}'
);

CREATE TABLE plan.dataset_version (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  import_run_id bigint NOT NULL REFERENCES plan.import_run,
  plan_year integer NOT NULL CHECK (plan_year BETWEEN 2014 AND 2100),
  state_code text NOT NULL CHECK (state_code ~ '^[A-Z]{2}$'),
  scope jsonb NOT NULL,
  content_key text NOT NULL CHECK (content_key ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  CHECK ((status = 'PUBLISHED') = (published_at IS NOT NULL))
);
CREATE UNIQUE INDEX dataset_version_published_content
  ON plan.dataset_version (content_key) WHERE status = 'PUBLISHED';

-- Rows read from each source file. Loaded and quarantined counts come from the data itself.
CREATE TABLE plan.source_reconciliation (
  dataset_version_id bigint NOT NULL REFERENCES plan.dataset_version,
  source_file_id bigint NOT NULL REFERENCES plan.data_source_file,
  rows_read bigint NOT NULL CHECK (rows_read >= 0),
  rows_in_scope bigint NOT NULL CHECK (rows_in_scope >= 0),
  rows_filtered jsonb NOT NULL,
  PRIMARY KEY (dataset_version_id, source_file_id)
);

CREATE TABLE plan.issuer (
  dataset_version_id bigint NOT NULL REFERENCES plan.dataset_version,
  issuer_id text NOT NULL CHECK (issuer_id ~ '^\d{5}$'),
  name text NOT NULL,
  source_file_id bigint NOT NULL REFERENCES plan.data_source_file,
  source_row bigint NOT NULL CHECK (source_row > 0),
  PRIMARY KEY (dataset_version_id, issuer_id)
);

CREATE TABLE plan.plan (
  dataset_version_id bigint NOT NULL,
  plan_id text NOT NULL CHECK (plan_id ~ '^\d{5}[A-Z]{2}\d{7}$'),
  issuer_id text NOT NULL,
  name text NOT NULL,
  product_id text NOT NULL,
  network_id text NOT NULL,
  service_area_id text NOT NULL,
  formulary_id text NOT NULL,
  plan_type text NOT NULL,
  metal_level text NOT NULL,
  design_type text NOT NULL,
  exchange_offering text NOT NULL,
  child_only_offering text NOT NULL,
  ehb_premium_fraction numeric CHECK (ehb_premium_fraction BETWEEN 0 AND 1),
  source_file_id bigint NOT NULL REFERENCES plan.data_source_file,
  source_row bigint NOT NULL CHECK (source_row > 0),
  PRIMARY KEY (dataset_version_id, plan_id),
  FOREIGN KEY (dataset_version_id, issuer_id) REFERENCES plan.issuer
);

CREATE TABLE plan.plan_variant (
  dataset_version_id bigint NOT NULL,
  variant_id text NOT NULL,
  plan_id text NOT NULL,
  name text NOT NULL,
  csr_variation text NOT NULL,
  hsa_eligible boolean NOT NULL,
  medical_drug_deductibles_integrated boolean NOT NULL,
  medical_drug_moop_integrated boolean NOT NULL,
  multiple_in_network_tiers boolean NOT NULL,
  sbc_url text,
  default_coinsurance jsonb NOT NULL,
  source_file_id bigint NOT NULL REFERENCES plan.data_source_file,
  source_row bigint NOT NULL CHECK (source_row > 0),
  PRIMARY KEY (dataset_version_id, variant_id),
  FOREIGN KEY (dataset_version_id, plan_id) REFERENCES plan.plan,
  CHECK (variant_id ~ '^\d{5}[A-Z]{2}\d{7}-\d{2}$' AND left(variant_id, 14) = plan_id)
);

CREATE TABLE plan.plan_variant_limit (
  dataset_version_id bigint NOT NULL,
  variant_id text NOT NULL,
  limit_type text NOT NULL CHECK (limit_type IN ('DEDUCTIBLE', 'MOOP')),
  benefit_scope text NOT NULL CHECK (benefit_scope IN ('MEDICAL', 'DRUG', 'COMBINED')),
  network text NOT NULL
    CHECK (network IN ('IN_TIER_1', 'IN_TIER_2', 'OUT_OF_NETWORK', 'COMBINED_IN_OUT')),
  coverage text NOT NULL
    CHECK (coverage IN ('INDIVIDUAL', 'FAMILY_PER_PERSON', 'FAMILY_PER_GROUP')),
  raw_text text NOT NULL,
  cents bigint CHECK (cents >= 0),
  PRIMARY KEY (dataset_version_id, variant_id, limit_type, benefit_scope, network, coverage),
  FOREIGN KEY (dataset_version_id, variant_id) REFERENCES plan.plan_variant
);

CREATE TABLE plan.plan_rate (
  dataset_version_id bigint NOT NULL,
  plan_id text NOT NULL,
  rating_area integer NOT NULL CHECK (rating_area > 0),
  age_band text NOT NULL,
  tobacco boolean NOT NULL,
  effective_on date NOT NULL,
  expires_on date NOT NULL CHECK (expires_on >= effective_on),
  cents bigint NOT NULL CHECK (cents > 0),
  source_file_id bigint NOT NULL REFERENCES plan.data_source_file,
  source_row bigint NOT NULL CHECK (source_row > 0),
  PRIMARY KEY (dataset_version_id, plan_id, rating_area, age_band, tobacco, effective_on),
  FOREIGN KEY (dataset_version_id, plan_id) REFERENCES plan.plan
);

CREATE TABLE plan.plan_benefit (
  dataset_version_id bigint NOT NULL,
  variant_id text NOT NULL,
  benefit_name text NOT NULL,
  is_covered boolean NOT NULL,
  is_ehb boolean NOT NULL,
  ehb_variance_reason text,
  has_quantity_limit boolean NOT NULL,
  limit_quantity text,
  limit_unit text,
  exclusions text,
  explanation text,
  excluded_from_in_network_moop boolean,
  excluded_from_out_of_network_moop boolean,
  source_file_id bigint NOT NULL REFERENCES plan.data_source_file,
  source_row bigint NOT NULL CHECK (source_row > 0),
  PRIMARY KEY (dataset_version_id, variant_id, benefit_name),
  FOREIGN KEY (dataset_version_id, variant_id) REFERENCES plan.plan_variant
);

CREATE TABLE plan.benefit_cost_sharing (
  dataset_version_id bigint NOT NULL,
  variant_id text NOT NULL,
  benefit_name text NOT NULL,
  network text NOT NULL CHECK (network IN ('IN_TIER_1', 'IN_TIER_2', 'OUT_OF_NETWORK')),
  copay_text text NOT NULL,
  coinsurance_text text NOT NULL,
  parse_status text NOT NULL CHECK (parse_status IN ('SUPPORTED', 'UNSUPPORTED')),
  parsed jsonb,
  reason_code text,
  source_file_id bigint NOT NULL REFERENCES plan.data_source_file,
  source_row bigint NOT NULL CHECK (source_row > 0),
  PRIMARY KEY (dataset_version_id, variant_id, benefit_name, network),
  FOREIGN KEY (dataset_version_id, variant_id, benefit_name) REFERENCES plan.plan_benefit,
  CHECK ((parse_status = 'SUPPORTED') = (parsed IS NOT NULL)),
  CHECK ((parse_status = 'UNSUPPORTED') = (reason_code IS NOT NULL))
);

CREATE TABLE plan.county_rating_area (
  dataset_version_id bigint NOT NULL REFERENCES plan.dataset_version,
  county_fips text NOT NULL CHECK (county_fips ~ '^\d{5}$'),
  county_name text NOT NULL,
  rating_area integer NOT NULL CHECK (rating_area > 0),
  source_file_id bigint NOT NULL REFERENCES plan.data_source_file,
  source_row bigint NOT NULL CHECK (source_row > 0),
  PRIMARY KEY (dataset_version_id, county_fips)
);

CREATE TABLE plan.county_service_area (
  dataset_version_id bigint NOT NULL,
  issuer_id text NOT NULL,
  service_area_id text NOT NULL,
  county_fips text NOT NULL,
  service_area_name text NOT NULL,
  covers_entire_state boolean NOT NULL,
  is_partial_county boolean NOT NULL,
  zip_codes text,
  source_file_id bigint NOT NULL REFERENCES plan.data_source_file,
  source_row bigint NOT NULL CHECK (source_row > 0),
  PRIMARY KEY (dataset_version_id, issuer_id, service_area_id, county_fips),
  FOREIGN KEY (dataset_version_id, issuer_id) REFERENCES plan.issuer,
  FOREIGN KEY (dataset_version_id, county_fips) REFERENCES plan.county_rating_area,
  CHECK (is_partial_county = (zip_codes IS NOT NULL))
);

CREATE TABLE plan.quarantine_row (
  dataset_version_id bigint NOT NULL REFERENCES plan.dataset_version,
  source_file_id bigint NOT NULL REFERENCES plan.data_source_file,
  source_row bigint NOT NULL CHECK (source_row > 0),
  reason text NOT NULL,
  detail text NOT NULL,
  raw_row jsonb NOT NULL,
  PRIMARY KEY (dataset_version_id, source_file_id, source_row)
);

CREATE FUNCTION plan.guard_dataset_version() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'DRAFT' THEN
      RAISE EXCEPTION 'A dataset version must start as DRAFT' USING ERRCODE = 'BQ001';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.status = 'PUBLISHED' THEN
    RAISE EXCEPTION 'Dataset version % is published and immutable', OLD.id
      USING ERRCODE = 'BQ001';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  IF NEW.status = 'PUBLISHED' THEN
    NEW.published_at := now();
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER guard_dataset_version
  BEFORE INSERT OR UPDATE OR DELETE ON plan.dataset_version
  FOR EACH ROW EXECUTE FUNCTION plan.guard_dataset_version();

CREATE FUNCTION plan.guard_published_change() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF EXISTS (SELECT FROM plan.dataset_version v
              WHERE v.id = OLD.dataset_version_id AND v.status = 'PUBLISHED') THEN
    RAISE EXCEPTION 'Dataset version % is published and immutable', OLD.dataset_version_id
      USING ERRCODE = 'BQ001';
  END IF;
  -- Moving a draft row into another version could otherwise change a published one.
  IF TG_OP = 'UPDATE' AND NEW.dataset_version_id <> OLD.dataset_version_id THEN
    RAISE EXCEPTION 'Rows cannot move between dataset versions' USING ERRCODE = 'BQ001';
  END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END $$;

CREATE FUNCTION plan.guard_published_insert() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  -- The lock makes publishing wait for inserts in progress, and the reverse.
  PERFORM FROM plan.dataset_version v
    WHERE v.id IN (SELECT dataset_version_id FROM inserted) FOR SHARE;
  IF EXISTS (SELECT FROM plan.dataset_version v
              WHERE v.id IN (SELECT dataset_version_id FROM inserted)
                AND v.status = 'PUBLISHED') THEN
    RAISE EXCEPTION 'Rows cannot be added to a published dataset version' USING ERRCODE = 'BQ001';
  END IF;
  RETURN NULL;
END $$;

CREATE FUNCTION plan.reject_change() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  RAISE EXCEPTION '% is not allowed on %.%', TG_OP, TG_TABLE_SCHEMA, TG_TABLE_NAME
    USING ERRCODE = 'BQ001';
END $$;

DO $$
DECLARE
  child text;
BEGIN
  FOREACH child IN ARRAY ARRAY[
    'source_reconciliation', 'issuer', 'plan', 'plan_variant', 'plan_variant_limit', 'plan_rate',
    'plan_benefit', 'benefit_cost_sharing', 'county_rating_area', 'county_service_area',
    'quarantine_row'
  ] LOOP
    EXECUTE format('CREATE TRIGGER guard_change BEFORE UPDATE OR DELETE ON plan.%I
      FOR EACH ROW EXECUTE FUNCTION plan.guard_published_change()', child);
    EXECUTE format('CREATE TRIGGER guard_insert AFTER INSERT ON plan.%I
      REFERENCING NEW TABLE AS inserted
      FOR EACH STATEMENT EXECUTE FUNCTION plan.guard_published_insert()', child);
    EXECUTE format('CREATE TRIGGER guard_truncate BEFORE TRUNCATE ON plan.%I
      FOR EACH STATEMENT EXECUTE FUNCTION plan.reject_change()', child);
  END LOOP;
END $$;

CREATE TRIGGER guard_truncate BEFORE TRUNCATE ON plan.dataset_version
  FOR EACH STATEMENT EXECUTE FUNCTION plan.reject_change();
CREATE TRIGGER guard_change BEFORE UPDATE OR DELETE OR TRUNCATE ON plan.data_source_file
  FOR EACH STATEMENT EXECUTE FUNCTION plan.reject_change();

GRANT SELECT, INSERT ON
  plan.data_source_file, plan.import_run, plan.dataset_version, plan.source_reconciliation,
  plan.issuer, plan.plan, plan.plan_variant, plan.plan_variant_limit, plan.plan_rate,
  plan.plan_benefit, plan.benefit_cost_sharing, plan.county_rating_area,
  plan.county_service_area, plan.quarantine_row
TO benefitiq_importer;
GRANT UPDATE (status) ON plan.dataset_version TO benefitiq_importer;
GRANT UPDATE (status, finished_at, counts) ON plan.import_run TO benefitiq_importer;

-- Views run with their owner's rights, so the runtime role needs no access to the tables.
CREATE VIEW plan.published_dataset_version WITH (security_barrier) AS
  SELECT id AS dataset_version_id, plan_year, state_code, scope, published_at
    FROM plan.dataset_version WHERE status = 'PUBLISHED';
GRANT SELECT ON plan.published_dataset_version TO benefitiq_app;

DO $$
DECLARE
  child text;
BEGIN
  FOREACH child IN ARRAY ARRAY[
    'issuer', 'plan', 'plan_variant', 'plan_variant_limit', 'plan_rate', 'plan_benefit',
    'benefit_cost_sharing', 'county_rating_area', 'county_service_area'
  ] LOOP
    EXECUTE format('CREATE VIEW plan.%I WITH (security_barrier) AS
      SELECT t.* FROM plan.%I t
       WHERE EXISTS (SELECT FROM plan.dataset_version v
                      WHERE v.id = t.dataset_version_id AND v.status = ''PUBLISHED'')',
      'published_' || child, child);
    EXECUTE format('GRANT SELECT ON plan.%I TO benefitiq_app', 'published_' || child);
  END LOOP;
END $$;
