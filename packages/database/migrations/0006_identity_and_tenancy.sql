-- Tenant context is the pair of transaction-local settings app.user_id and app.tenant_id. Both are
-- set from the authenticated principal only. Without them every policy below matches no row.

CREATE TABLE app.tenant (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  name text NOT NULL CHECK (name LIKE '%(Synthetic)'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE app.app_user (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  issuer text NOT NULL,
  subject text NOT NULL,
  display_name text NOT NULL CHECK (display_name LIKE '%(Synthetic)'),
  email text NOT NULL CHECK (email LIKE '%@example.test'),
  UNIQUE (issuer, subject)
);

CREATE TABLE app.membership (
  tenant_id uuid NOT NULL REFERENCES app.tenant (id),
  -- One employer for each user.
  user_id uuid PRIMARY KEY REFERENCES app.app_user (id),
  role text NOT NULL
    CHECK (role IN ('EMPLOYER_ADMIN', 'EMPLOYER_APPROVER', 'EMPLOYER_VIEWER', 'EMPLOYEE')),
  UNIQUE (tenant_id, user_id)
);

CREATE TABLE app.platform_role (
  user_id uuid NOT NULL REFERENCES app.app_user (id),
  role text NOT NULL CHECK (role IN ('PLATFORM_ADMIN', 'DATA_STEWARD')),
  PRIMARY KEY (user_id, role)
);

-- Payroll data that the employer already holds. Histories are arrays of {from, value}.
CREATE TABLE app.employee (
  tenant_id uuid NOT NULL REFERENCES app.tenant (id),
  id uuid NOT NULL DEFAULT uuidv7(),
  user_id uuid UNIQUE,
  name text NOT NULL CHECK (name LIKE '%(Synthetic)'),
  classes text[] NOT NULL,
  employment jsonb NOT NULL CHECK (jsonb_typeof(employment) = 'array'),
  worksites jsonb NOT NULL CHECK (jsonb_typeof(worksites) = 'array'),
  pay_kind text NOT NULL CHECK (pay_kind IN ('HOURLY', 'SALARIED')),
  pay jsonb NOT NULL CHECK (jsonb_typeof(pay) = 'array'),
  annual_wages jsonb NOT NULL CHECK (jsonb_typeof(annual_wages) = 'object'),
  PRIMARY KEY (tenant_id, id),
  -- The linked user must be a member of the same tenant.
  FOREIGN KEY (tenant_id, user_id) REFERENCES app.membership (tenant_id, user_id)
);

-- Data that belongs to the employee alone. No employer role can read it.
CREATE TABLE app.employee_private (
  tenant_id uuid NOT NULL,
  employee_id uuid NOT NULL,
  household_income jsonb NOT NULL CHECK (jsonb_typeof(household_income) = 'array'),
  household_members jsonb NOT NULL CHECK (jsonb_typeof(household_members) = 'array'),
  residence jsonb NOT NULL CHECK (jsonb_typeof(residence) = 'array'),
  PRIMARY KEY (tenant_id, employee_id),
  FOREIGN KEY (tenant_id, employee_id) REFERENCES app.employee (tenant_id, id)
);

CREATE TABLE app.audit_event (
  tenant_id uuid NOT NULL REFERENCES app.tenant (id),
  id uuid NOT NULL DEFAULT uuidv7(),
  actor_user_id uuid NOT NULL REFERENCES app.app_user (id),
  action text NOT NULL CHECK (action ~ '^[A-Z_]{1,60}$'),
  entity_type text NOT NULL CHECK (entity_type ~ '^[A-Z_]{1,60}$'),
  entity_id uuid NOT NULL,
  request_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id)
);

ALTER TABLE app.tenant ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.tenant FORCE ROW LEVEL SECURITY;
ALTER TABLE app.app_user ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.app_user FORCE ROW LEVEL SECURITY;
ALTER TABLE app.membership ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.membership FORCE ROW LEVEL SECURITY;
ALTER TABLE app.platform_role ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.platform_role FORCE ROW LEVEL SECURITY;
ALTER TABLE app.employee ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.employee FORCE ROW LEVEL SECURITY;
ALTER TABLE app.employee_private ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.employee_private FORCE ROW LEVEL SECURITY;
ALTER TABLE app.audit_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.audit_event FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_context ON app.tenant
  USING (id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (id = nullif(current_setting('app.tenant_id', true), '')::uuid);

-- A verified token names an issuer and a subject before the user id is known.
CREATE POLICY own_identity ON app.app_user
  USING (
    id = nullif(current_setting('app.user_id', true), '')::uuid
    OR (
      issuer = nullif(current_setting('app.issuer', true), '')
      AND subject = nullif(current_setting('app.subject', true), '')
    )
  );

CREATE POLICY tenant_context ON app.membership
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
-- Lets the tenant be found before tenant context exists.
CREATE POLICY own_membership ON app.membership FOR SELECT
  USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid);

CREATE POLICY own_roles ON app.platform_role
  USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid);

CREATE POLICY tenant_context ON app.employee
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY own_record_or_employer_role ON app.employee AS RESTRICTIVE FOR SELECT
  USING (
    user_id = nullif(current_setting('app.user_id', true), '')::uuid
    OR EXISTS (
      SELECT FROM app.membership AS m
       WHERE m.user_id = nullif(current_setting('app.user_id', true), '')::uuid
         AND m.tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
         AND m.role IN ('EMPLOYER_ADMIN', 'EMPLOYER_APPROVER', 'EMPLOYER_VIEWER')
    )
  );

CREATE POLICY tenant_context ON app.employee_private
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY own_record ON app.employee_private AS RESTRICTIVE
  USING (
    EXISTS (
      SELECT FROM app.employee AS e
       WHERE e.tenant_id = employee_private.tenant_id
         AND e.id = employee_private.employee_id
         AND e.user_id = nullif(current_setting('app.user_id', true), '')::uuid
    )
  );

CREATE POLICY tenant_context ON app.audit_event
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY own_actor ON app.audit_event AS RESTRICTIVE FOR INSERT
  WITH CHECK (actor_user_id = nullif(current_setting('app.user_id', true), '')::uuid);

CREATE FUNCTION app.reject_audit_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'app.audit_event is append-only' USING ERRCODE = 'restrict_violation';
END
$$;

-- A statement trigger fires even when row policies hide every row.
CREATE TRIGGER audit_event_append_only
  BEFORE UPDATE OR DELETE OR TRUNCATE ON app.audit_event
  FOR EACH STATEMENT EXECUTE FUNCTION app.reject_audit_change();

GRANT SELECT ON app.tenant, app.app_user, app.membership, app.platform_role, app.employee,
  app.employee_private, app.audit_event TO benefitiq_app;
-- The id and the time come from the database.
GRANT INSERT (tenant_id, actor_user_id, action, entity_type, entity_id, request_id)
  ON app.audit_event TO benefitiq_app;
