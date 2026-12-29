-- Facts an employer needs to set and test allowances. docs/SECURITY_MODEL.md gives the rule behind
-- each one.
ALTER TABLE app.employee
  ADD COLUMN date_of_birth date,
  ADD COLUMN hired_on date,
  -- The first day on which the ICHRA can take effect for the employee.
  ADD COLUMN ichra_effective_on date CHECK (extract(day FROM ichra_effective_on) = 1),
  -- How many dependents, and never who they are.
  ADD COLUMN dependent_count jsonb CHECK (jsonb_typeof(dependent_count) = 'array'),
  ADD COLUMN home_of_record jsonb CHECK (jsonb_typeof(home_of_record) = 'array');

-- The employee's own date of birth moves out of the private record. Row policies bind the owner, so
-- they are lifted for this transaction only. The tables stay locked until it ends.
ALTER TABLE app.employee NO FORCE ROW LEVEL SECURITY;
ALTER TABLE app.employee_private NO FORCE ROW LEVEL SECURITY;

UPDATE app.employee AS e
   SET date_of_birth = (
     SELECT (member ->> 'dateOfBirth')::date
       FROM jsonb_array_elements(p.household_members) AS entry,
            jsonb_array_elements(entry -> 'value') AS member
      WHERE member ->> 'relationship' = 'SELF'
      LIMIT 1)
  FROM app.employee_private AS p
 WHERE p.tenant_id = e.tenant_id AND p.employee_id = e.id;

UPDATE app.employee_private AS p
   SET household_members = (
     SELECT jsonb_agg(
              jsonb_set(entry, '{value}', (
                SELECT coalesce(jsonb_agg(
                         CASE member ->> 'relationship'
                           WHEN 'SELF' THEN member - 'dateOfBirth'
                           ELSE member
                         END ORDER BY place), '[]')
                  FROM jsonb_array_elements(entry -> 'value') WITH ORDINALITY AS m (member, place)))
              ORDER BY position)
       FROM jsonb_array_elements(p.household_members) WITH ORDINALITY AS h (entry, position))
 WHERE jsonb_array_length(p.household_members) > 0;

-- Not validated, because the seed completes rows that already exist. New and changed rows are checked.
ALTER TABLE app.employee ADD CONSTRAINT employer_record_complete CHECK (
  num_nulls(date_of_birth, hired_on, ichra_effective_on, dependent_count, home_of_record) = 0
) NOT VALID;
ALTER TABLE app.employee_private ADD CONSTRAINT own_birth_date_not_private CHECK (
  NOT jsonb_path_exists(
    household_members, '$[*].value[*] ? (@.relationship == "SELF" && exists(@.dateOfBirth))')
);
ALTER TABLE app.employee FORCE ROW LEVEL SECURITY;
ALTER TABLE app.employee_private FORCE ROW LEVEL SECURITY;
