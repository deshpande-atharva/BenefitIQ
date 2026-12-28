-- Lets the importer refresh planner statistics after a load without owning the tables or holding
-- the MAINTAIN privilege, which would also allow it to lock, cluster and reindex them.
CREATE FUNCTION plan.analyze_dataset_tables() RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  ANALYZE plan.dataset_version, plan.issuer, plan.plan, plan.plan_variant,
    plan.plan_variant_limit, plan.plan_variant_modifier, plan.plan_rate, plan.plan_benefit,
    plan.benefit_cost_sharing, plan.county_rating_area, plan.county_service_area;
END $$;

REVOKE EXECUTE ON FUNCTION plan.analyze_dataset_tables() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION plan.analyze_dataset_tables() TO benefitiq_importer;
