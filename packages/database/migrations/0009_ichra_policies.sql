-- Places of work, which classes by rating area and the location safe harbor refer to. An employee's
-- worksite history names them.
CREATE TABLE app.worksite (
  tenant_id uuid NOT NULL REFERENCES app.tenant (id),
  name text NOT NULL CHECK (name LIKE '%(Synthetic)'),
  county_fips text NOT NULL CHECK (county_fips ~ '^\d{5}$'),
  zip_code text NOT NULL CHECK (zip_code ~ '^\d{5}$'),
  -- The state and the area, such as WI-2.
  rating_area text NOT NULL CHECK (rating_area ~ '^[A-Z]{2}-\d{1,3}$'),
  PRIMARY KEY (tenant_id, name)
);

-- One version of an employer's ICHRA terms for a plan year, with what the employer fixes before the
-- year starts.
CREATE TABLE app.ichra_policy_version (
  tenant_id uuid NOT NULL REFERENCES app.tenant (id),
  id uuid NOT NULL DEFAULT uuidv7(),
  plan_year_type text NOT NULL CHECK (plan_year_type IN ('CALENDAR', 'NON_CALENDAR')),
  plan_year_starts_on date NOT NULL CHECK (extract(day FROM plan_year_starts_on) = 1),
  version integer NOT NULL CHECK (version > 0),
  full_time_definition text NOT NULL
    CHECK (full_time_definition IN ('SECTION_105H', 'SECTION_4980H')),
  part_time_definition text NOT NULL
    CHECK (part_time_definition IN ('SECTION_105H', 'SECTION_4980H')),
  seasonal_definition text NOT NULL
    CHECK (seasonal_definition IN ('SECTION_105H', 'SECTION_4980H')),
  look_back text NOT NULL CHECK (look_back IN ('LOOK_BACK_MONTH', 'CURRENT_MONTH')),
  -- Average full-time employees with equivalents in the calendar year before.
  preceding_year_full_time_equivalents integer NOT NULL
    CHECK (preceding_year_full_time_equivalents >= 0),
  employees_expected integer NOT NULL CHECK (employees_expected > 0),
  poverty_guideline_year integer NOT NULL,
  poverty_guideline_region text NOT NULL
    CHECK (poverty_guideline_region IN ('CONTIGUOUS', 'ALASKA', 'HAWAII')),
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED')),
  published_at timestamptz,
  published_by uuid,
  PRIMARY KEY (tenant_id, id),
  UNIQUE (tenant_id, plan_year_starts_on, version),
  FOREIGN KEY (tenant_id, published_by) REFERENCES app.membership (tenant_id, user_id),
  CHECK ((plan_year_type = 'CALENDAR') = (extract(month FROM plan_year_starts_on) = 1)),
  CHECK (num_nulls(published_at, published_by) = CASE status WHEN 'PUBLISHED' THEN 0 ELSE 2 END)
);

-- The terms are fixed for the plan year, so only one version of them can be in force.
CREATE UNIQUE INDEX one_published_policy_per_plan_year
  ON app.ichra_policy_version (tenant_id, plan_year_starts_on) WHERE status = 'PUBLISHED';

CREATE TABLE app.ichra_policy_class (
  tenant_id uuid NOT NULL,
  policy_id uuid NOT NULL,
  class_key text NOT NULL CHECK (class_key ~ '^[a-z0-9-]{1,60}$'),
  position integer NOT NULL,
  name text NOT NULL,
  criteria jsonb NOT NULL CHECK (jsonb_typeof(criteria) = 'array'),
  group_plan_offered boolean NOT NULL,
  ichra_offered boolean NOT NULL,
  ichra_for_hires_from date,
  PRIMARY KEY (tenant_id, policy_id, class_key),
  UNIQUE (tenant_id, policy_id, position),
  FOREIGN KEY (tenant_id, policy_id) REFERENCES app.ichra_policy_version (tenant_id, id)
);

CREATE TABLE app.ichra_policy_allowance (
  tenant_id uuid NOT NULL,
  policy_id uuid NOT NULL,
  class_key text NOT NULL,
  from_age integer NOT NULL CHECK (from_age BETWEEN 0 AND 130),
  dependents integer NOT NULL CHECK (dependents BETWEEN 0 AND 20),
  monthly_cents bigint NOT NULL CHECK (monthly_cents >= 0),
  PRIMARY KEY (tenant_id, policy_id, class_key, from_age, dependents),
  FOREIGN KEY (tenant_id, policy_id, class_key)
    REFERENCES app.ichra_policy_class (tenant_id, policy_id, class_key)
);

-- Amounts promised to one employee. Apart from the schedule, because colleagues must not see them.
CREATE TABLE app.ichra_policy_individual_amount (
  tenant_id uuid NOT NULL,
  policy_id uuid NOT NULL,
  class_key text NOT NULL,
  employee_id uuid NOT NULL,
  monthly_cents bigint NOT NULL CHECK (monthly_cents >= 0),
  PRIMARY KEY (tenant_id, policy_id, class_key, employee_id),
  FOREIGN KEY (tenant_id, policy_id, class_key)
    REFERENCES app.ichra_policy_class (tenant_id, policy_id, class_key),
  FOREIGN KEY (tenant_id, employee_id) REFERENCES app.employee (tenant_id, id)
);

DO $$
DECLARE
  name text;
BEGIN
  FOREACH name IN ARRAY ARRAY['worksite', 'ichra_policy_version', 'ichra_policy_class',
                              'ichra_policy_allowance', 'ichra_policy_individual_amount'] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY', name);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY', name);
    EXECUTE format($policy$CREATE POLICY tenant_context ON app.%I
      USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)$policy$, name);
  END LOOP;
  -- Whoever can see a version can see its parts.
  FOREACH name IN ARRAY ARRAY['ichra_policy_class', 'ichra_policy_allowance',
                              'ichra_policy_individual_amount'] LOOP
    EXECUTE format($policy$CREATE POLICY visible_version ON app.%1$I AS RESTRICTIVE FOR SELECT
      USING (EXISTS (SELECT FROM app.ichra_policy_version AS v
                      WHERE v.tenant_id = %1$I.tenant_id AND v.id = %1$I.policy_id))$policy$, name);
  END LOOP;
END $$;

-- Employees see terms in force, and not drafts.
CREATE POLICY published_or_employer_role ON app.ichra_policy_version AS RESTRICTIVE FOR SELECT
  USING (
    status = 'PUBLISHED'
    OR EXISTS (
      SELECT FROM app.membership AS m
       WHERE m.user_id = nullif(current_setting('app.user_id', true), '')::uuid
         AND m.tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
         AND m.role IN ('EMPLOYER_ADMIN', 'EMPLOYER_APPROVER', 'EMPLOYER_VIEWER')
    )
  );
-- The policy on app.employee shows an employee their own row, and an employer role every row.
CREATE POLICY visible_employee ON app.ichra_policy_individual_amount AS RESTRICTIVE FOR SELECT
  USING (EXISTS (SELECT FROM app.employee AS e
                  WHERE e.tenant_id = ichra_policy_individual_amount.tenant_id
                    AND e.id = ichra_policy_individual_amount.employee_id));

CREATE FUNCTION app.guard_policy_version() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'DRAFT' THEN
      RAISE EXCEPTION 'A policy version starts as a draft' USING ERRCODE = 'BQ001';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.status = 'PUBLISHED' THEN
    RAISE EXCEPTION 'Policy version % is published and immutable', OLD.id USING ERRCODE = 'BQ001';
  END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END $$;

CREATE FUNCTION app.guard_policy_part() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  part record;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.tenant_id, NEW.policy_id) IS DISTINCT FROM (OLD.tenant_id, OLD.policy_id) THEN
    RAISE EXCEPTION 'Rows cannot move between policy versions' USING ERRCODE = 'BQ001';
  END IF;
  part := CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
  -- The lock makes publishing wait for changes in progress, and the reverse.
  PERFORM FROM app.ichra_policy_version AS v
    WHERE v.tenant_id = part.tenant_id AND v.id = part.policy_id FOR SHARE;
  IF EXISTS (SELECT FROM app.ichra_policy_version AS v
              WHERE v.tenant_id = part.tenant_id AND v.id = part.policy_id
                AND v.status = 'PUBLISHED') THEN
    RAISE EXCEPTION 'Policy version % is published and immutable', part.policy_id
      USING ERRCODE = 'BQ001';
  END IF;
  RETURN part;
END $$;

CREATE FUNCTION app.reject_policy_truncate() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'Policy tables cannot be truncated' USING ERRCODE = 'BQ001';
END $$;

CREATE TRIGGER guard_version BEFORE INSERT OR UPDATE OR DELETE ON app.ichra_policy_version
  FOR EACH ROW EXECUTE FUNCTION app.guard_policy_version();
CREATE TRIGGER guard_truncate BEFORE TRUNCATE ON app.ichra_policy_version
  FOR EACH STATEMENT EXECUTE FUNCTION app.reject_policy_truncate();
DO $$
DECLARE
  name text;
BEGIN
  FOREACH name IN ARRAY ARRAY['ichra_policy_class', 'ichra_policy_allowance',
                              'ichra_policy_individual_amount'] LOOP
    EXECUTE format('CREATE TRIGGER guard_part BEFORE INSERT OR UPDATE OR DELETE ON app.%I
      FOR EACH ROW EXECUTE FUNCTION app.guard_policy_part()', name);
    EXECUTE format('CREATE TRIGGER guard_truncate BEFORE TRUNCATE ON app.%I
      FOR EACH STATEMENT EXECUTE FUNCTION app.reject_policy_truncate()', name);
  END LOOP;
END $$;

-- The API reads policies. Only the owner's seed command writes them.
GRANT SELECT ON app.worksite, app.ichra_policy_version, app.ichra_policy_class,
  app.ichra_policy_allowance, app.ichra_policy_individual_amount TO benefitiq_app;
-- An employee may change their own household. The row policy decides whose record it is.
GRANT UPDATE (household_income, household_members) ON app.employee_private TO benefitiq_app;
