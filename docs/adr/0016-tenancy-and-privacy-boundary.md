# ADR-0016: Employer tenants and an employee privacy boundary in the database

Status: Accepted, 2026-12-28. It carries out the row-level security part of [ADR-0003](0003-postgresql-and-least-privilege.md).

## Context

An employer sponsors an ICHRA and holds payroll data. The affordability tests also need household income, family members and home address. An employer has no need to see those, and employees should not have to trust application code to hide them. This has to exist before any feature stores such data.

## Options

- **Tenant isolation:** filters in resolvers, a database per employer, or shared tables with forced row policies.
- **Privacy:** hide fields in resolvers, encrypt them for each employee, or give private data its own table and policy.

## Decision

- Shared tables with forced row policies and transaction-local context.
- A tenant is an employer. Each user belongs to at most one, which the key of `app.membership` enforces.
- Household data is in `app.employee_private`. Its policy requires that the employee is linked to the current user. Employer roles read no rows of it, in their own tenant too.
- `app.employee` holds only what an employer already has. Colleagues cannot read each other's rows.
- Policies that narrow access are `RESTRICTIVE`, so a permissive policy added later cannot widen it.
- `resolvePrincipal` is the only way to get a principal, and `withPrincipal` and `withTenant` the only ways to use one.
- Platform roles have their own table and are not used yet.
- Plan data and employer premium tables stay global, because they are public.

### Administrators who serve several employers

Third-party administrators are deferred. The intended design is an explicit choice of employer that the server checks against a membership and stores in the session. Every later request reads it from there. It is never a request parameter, so a changed parameter cannot switch tenants. The one-membership rule would become one row for each user and employer.

## Consequences

- A query that forgets its filter returns the right rows anyway.
- The owner is bound too, so seeds and data migrations must set context for each tenant.
- Each request that needs data uses at least two short transactions, one to find the principal and one to do the work.
- Employers cannot see dates of birth. Allowances that vary by age will need a way to use an age without showing more than the employer may know.
- Support staff cannot look at an employee's private data to help them.

## Revisit when

- A third-party administrator needs several employers.
- Allowances by age are published to real screens.
- Measurements show that the policies slow down a list.
