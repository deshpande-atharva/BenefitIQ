# ADR-0012: Product direction: ICHRA decision and reconciliation platform

Status: Accepted, 2026-12-27

## Context

The first product definition ended in a simulated purchase of coverage. A simulated purchase proves little: the real transaction belongs to Exchanges, insurers and licensed agents. The questions left to an ICHRA sponsor and its employees are different ones: what an allowance is worth against real plans, whether an offer is affordable under each rule, and whether each reimbursement is backed by proof of coverage.

## Evidence

The sources are listed in [Domain research](../DOMAIN_RESEARCH.md#ichra-structure-and-responsibilities).

- Employees own the coverage. The employer funds it and must not select or endorse an issuer or plan.
- Allowances must be offered on the same terms within a class. Only age and the number of dependents may raise them, and age by at most 3:1.
- Reimbursement depends on proof of coverage, first for the plan year and then with each request.
- Employee affordability and the employer safe harbors use different income, location and timing. CMS publishes a separate look-up table for employers.
- CMS publishes provider directory data "AS IS", without a quality review.

## Options

1. Keep simulated purchasing as the central workflow.
2. Build a general plan-comparison site.
3. Build decision support and reconciliation for ICHRA sponsors and their employees.

## Decision

Option 3. The product compares plans neutrally, tests allowances and affordability, and reconciles proof of coverage with reimbursements. AI only explains results that the deterministic core produced.

This supersedes the purchase workflow in earlier requirements. [ADR-0009](0009-ichra-employer-model.md) still describes the employer model.

## Consequences

- The rules engine comes first, and knows nothing about users, employers or AI.
- Rankings exist only within one scenario. There is no combined score, because choosing weights would be a recommendation.
- Affordability tests stay separate and carry their own stamps.
- Coverage records replace purchase records. They hold what the employee reported and the evidence for it.
- Employers must never see employees' plan browsing or health information.

## Non-goals

Enrollment, insurer integration, EDI 834, licensed advice, plan steering, verified-network claims, employer penalty amounts without a primary source, and real health information.

## Revisit when

- Final section 4980H regulations or new CHOICE Arrangement rules change an employer's duties.
- Sponsors turn out to need a licensed or transactional function that this scope excludes.
