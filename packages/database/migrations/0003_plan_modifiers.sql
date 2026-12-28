-- Plan-level fields that change what a member pays for a single service. Versions published before
-- this table existed have no rows here, so readers must treat a missing row as unknown.
CREATE TABLE plan.plan_variant_modifier (
  dataset_version_id bigint NOT NULL,
  variant_id text NOT NULL,
  -- Primary care visits before cost sharing starts. Zero means it starts with the first visit.
  free_primary_care_visits integer NOT NULL CHECK (free_primary_care_visits BETWEEN 0 AND 366),
  -- Primary care visits charged a copay before the deductible or coinsurance starts.
  primary_care_copay_visits integer NOT NULL CHECK (primary_care_copay_visits BETWEEN 0 AND 366),
  -- Days on which a per-day inpatient copay is charged. Zero means every day.
  inpatient_copay_maximum_days integer NOT NULL
    CHECK (inpatient_copay_maximum_days BETWEEN 0 AND 366),
  -- Null when no maximum is filed.
  specialty_drug_maximum_cents bigint CHECK (specialty_drug_maximum_cents > 0),
  PRIMARY KEY (dataset_version_id, variant_id),
  FOREIGN KEY (dataset_version_id, variant_id) REFERENCES plan.plan_variant
);

CREATE TRIGGER guard_change BEFORE UPDATE OR DELETE ON plan.plan_variant_modifier
  FOR EACH ROW EXECUTE FUNCTION plan.guard_published_change();
CREATE TRIGGER guard_insert AFTER INSERT ON plan.plan_variant_modifier
  REFERENCING NEW TABLE AS inserted
  FOR EACH STATEMENT EXECUTE FUNCTION plan.guard_published_insert();
CREATE TRIGGER guard_truncate BEFORE TRUNCATE ON plan.plan_variant_modifier
  FOR EACH STATEMENT EXECUTE FUNCTION plan.reject_change();

GRANT SELECT, INSERT ON plan.plan_variant_modifier TO benefitiq_importer;

CREATE VIEW plan.published_plan_variant_modifier WITH (security_barrier) AS
  SELECT t.* FROM plan.plan_variant_modifier t
   WHERE EXISTS (SELECT FROM plan.dataset_version v
                  WHERE v.id = t.dataset_version_id AND v.status = 'PUBLISHED');
GRANT SELECT ON plan.published_plan_variant_modifier TO benefitiq_app;
