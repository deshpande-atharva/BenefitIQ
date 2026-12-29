# Product requirements

BenefitIQ is a deterministic, auditable decision and reconciliation platform for ICHRA (now branded by CMS/SBA as CHOICE Arrangement). An individual coverage health reimbursement arrangement (ICHRA) lets an employer fund health coverage that employees choose and buy themselves.

- **Employers** simulate allowances by employee class and see affordability under each safe harbor. They get no view that ranks or recommends plans.
- **Employees** compare plans neutrally across several scenarios of care.
- **Administrators** reconcile proof of coverage with reimbursements.
- **An optional AI narrator** explains results. A verifier checks each claim before it is shown.

BenefitIQ never enrolls anyone, never connects to insurers, never gives licensed advice and never claims that a provider's network status is verified. It uses synthetic people only.

## Milestones

| Milestone | Outcome                                                                                       | Depends on |
| --------- | --------------------------------------------------------------------------------------------- | ---------- |
| R1        | Decision workspace slice: real plan subset, rules engine, affordability, identity and tenancy | Foundation |
| R2        | Complete frontend behavior for the workspace                                                  | R1         |
| R3        | Renewal and plan-year change impact, with validated correctness                               | R1         |
| R4        | Substantiation and reimbursement reconciliation                                               | R1         |
| R5        | Contribution simulation, policy publishing and administration                                 | R1         |
| R6        | Evaluated AI narrator                                                                         | R1         |
| R7        | Asynchronous processing and an operated AWS deployment                                        | R1         |

After R1, the milestones do not depend on one another.

## Functional requirements

| ID    | Requirement                                                                                                                                                                                                                                                                                                                                                                               | Milestone | State              |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ------------------ |
| FR-01 | Versioned plan catalogue from Exchange PUFs                                                                                                                                                                                                                                                                                                                                               | R1        | One state and year |
| FR-02 | Plan availability                                                                                                                                                                                                                                                                                                                                                                         | R1        | Data only          |
| FR-03 | Household premium                                                                                                                                                                                                                                                                                                                                                                         | R1        | Engine only        |
| FR-04 | Versioned utilization scenarios with allowed-amount provenance                                                                                                                                                                                                                                                                                                                            | R1        | Engine only        |
| FR-05 | Scenario cost estimation with the full cost taxonomy and result states                                                                                                                                                                                                                                                                                                                    | R1        | Engine only        |
| FR-06 | Scenario comparison: per-scenario rankings, ranking reversals, worst-case bound with exclusions, and sensitivity; no single best-plan score                                                                                                                                                                                                                                               | R1        | Engine only        |
| FR-07 | Three separate affordability and net-cost tests: employee premium tax credit affordability, employer section 4980H safe harbors, and illustrative employee net cost                                                                                                                                                                                                                       | R1        | Engine only        |
| FR-08 | Versioned employer look-up source for the lowest-cost silver plan (LCSP)                                                                                                                                                                                                                                                                                                                  | R1        | Engine only        |
| FR-09 | ICHRA class and same-terms validation: age variation up to 3:1, dependent count, permitted classes, and minimum class sizes where they apply                                                                                                                                                                                                                                              | R1        | Engine only        |
| FR-10 | Classification of inputs by how often they may change: locked for the plan year, monthly, or event-driven                                                                                                                                                                                                                                                                                 | R1        | Engine only        |
| FR-11 | OIDC authentication, server-side tenant resolution and forced RLS, with employers as plan sponsors                                                                                                                                                                                                                                                                                        | R1        | Implemented        |
| FR-12 | Privacy boundary: employers see substantiation status and amounts, never employees' plan browsing or health information                                                                                                                                                                                                                                                                   | R1, R4    | Partly implemented |
| FR-13 | Neutral employee decision workspace (GraphQL and Next.js)                                                                                                                                                                                                                                                                                                                                 | R1, R2    | Planned            |
| FR-14 | Employer views of class affordability and contribution simulation, with distributional outcomes                                                                                                                                                                                                                                                                                           | R5        | Planned            |
| FR-15 | Coverage records and substantiation, distinguishing attestation from document evidence                                                                                                                                                                                                                                                                                                    | R4        | Planned            |
| FR-16 | Reimbursement reconciliation through these states: offered, notice delivered, opted in or out, coverage substantiated, premium documented, reimbursement approved and paid, excess-premium deduction where the purchase channel permits, coverage month active, allowance remaining, and renewal or plan change detected. Forfeited allowances and lapsed coverage are handled explicitly | R4        | Planned            |
| FR-17 | Maker-checker policy publishing                                                                                                                                                                                                                                                                                                                                                           | R5        | Planned            |
| FR-18 | Renewal and plan-year change impact, using the plan crosswalk and year-over-year comparison                                                                                                                                                                                                                                                                                               | R3        | Planned            |
| FR-19 | Directory and formulary claims with provenance and freshness                                                                                                                                                                                                                                                                                                                              | R3        | Planned            |
| FR-20 | Evidence-grounded AI narrator with claim-level verification and evaluation                                                                                                                                                                                                                                                                                                                | R6        | Planned            |
| FR-21 | Asynchronous processing                                                                                                                                                                                                                                                                                                                                                                   | R7        | Planned            |
| FR-22 | Terraform-defined AWS deployment with operational drills                                                                                                                                                                                                                                                                                                                                  | R7        | Planned            |
| FR-23 | Audit trail                                                                                                                                                                                                                                                                                                                                                                               | R1, R4    | Partly implemented |

## Non-functional requirements

- **Correctness:** results are reproducible from their recorded dataset, scenario, parameter, mapping and engine versions.
- **Honesty:** unknown and unsupported components are shown as such, never as zero.
- **Neutrality:** plans can be ordered by cost within one stated scenario. Nothing combines scenarios into a score or a recommendation.
- **Accessibility:** WCAG 2.2 AA is the target. Automated checks run on every page; manual keyboard and screen-reader review is planned for R2.
- **Security:** least-privilege database roles, tenant isolation enforced in the database, and no secrets in the repository or logs.
- **Privacy:** synthetic person data only.
- **Operability:** liveness and readiness are separate, and logs are structured and carry a request ID.
- **Performance:** no targets are set yet. They will be set from measurements of the R1 slice.

## Non-goals

- Enrolling anyone, or sending applications to an Exchange or insurer.
- Insurer integration and EDI 834 files. Those would belong to a separate group-benefits project.
- Licensed insurance, medical, legal or tax advice.
- Steering employees toward a plan or insurer.
- Claims that a provider or drug is verified as in network or covered.
- Dollar figures for employer penalties without a primary source.
- Predicting real procedure prices or a person's real health spending.
- Real protected health information.
