# Product requirements

BenefitIQ serves three groups: individuals comparing ACA individual-market plans, employees choosing a plan with an ICHRA allowance, and employer administrators who author and publish ICHRA contribution policies.

None of the functional requirements below is implemented yet.

## Milestones

| Milestone | Outcome                                                              | Depends on |
| --------- | -------------------------------------------------------------------- | ---------- |
| R1        | End-to-end slice: real plan subset, identity, rules, mock enrollment | Foundation |
| R2        | Core full-stack product with complete frontend behavior              | R1         |
| R3        | Production data pipeline and advanced insurance correctness          | R2         |
| R4        | Evaluated AI assistance                                              | R1         |
| R5        | Asynchronous processing and an operated AWS deployment               | R1         |
| R6        | Employer ICHRA administration and impact simulation                  | R3         |

R4 and R5 are independent of each other.

## Functional requirements

| ID    | Requirement                                                                                                                                                         | Milestone |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| FR-01 | Versioned plan catalogue from Exchange PUFs                                                                                                                         | R1, R3    |
| FR-02 | Plan availability by county, service area, rating area and household                                                                                                | R1        |
| FR-03 | Household premium with age rating, tobacco and family-counting rules, using exact arithmetic                                                                        | R1        |
| FR-04 | Versioned utilization-scenario library with allowed-amount assumptions and provenance                                                                               | R1        |
| FR-05 | Cost estimation with the full cost taxonomy, line-item breakdowns and explicit result states                                                                        | R1, R3    |
| FR-06 | Eligibility with reason codes: availability, catastrophic, HSA, enrollment window and SEP; later CSR and ICHRA class                                                | R1, R3    |
| FR-07 | APTC and CSR estimates per plan-year rule set, labelled as estimates                                                                                                | R1, R3    |
| FR-08 | ICHRA affordability as two separate rules: an employee-side household estimate and an employer safe-harbor test                                                     | R3, R6    |
| FR-09 | OIDC authentication, server-side tenant resolution, RBAC and forced RLS, delivered before enrollment                                                                | R1        |
| FR-10 | Server-rendered comparison pages and an interactive multi-scenario estimator sharing one rules package                                                              | R1, R2    |
| FR-11 | Accessible data-dense comparison tables and detailed cost-breakdown exploration                                                                                     | R2        |
| FR-12 | Simulated multi-step enrollment pinned to data and policy versions: idempotent, re-verified by the server, recoverable form state, policy-version conflict handling | R1, R2    |
| FR-13 | Loading, error, offline and recovery states                                                                                                                         | R2        |
| FR-14 | Provider and drug coverage through the Marketplace API, with a cache and an explicit "unknown" state                                                                | R3        |
| FR-15 | Production data pipeline: quarantine, lineage, incremental re-import, cross-year schema mapping                                                                     | R3        |
| FR-16 | Versioned SBC corpus, evidence-grounded Q&A, claim-level verification, abstention                                                                                   | R4        |
| FR-17 | Multi-agent assistant with deterministic and single-agent baselines, durable checkpoints, human-in-the-loop, budgets and streamed progress                          | R4        |
| FR-18 | Policy evidence and citation explorer                                                                                                                               | R4        |
| FR-19 | Outbox, queue, idempotent consumers, dead-letter queue, replay                                                                                                      | R5        |
| FR-20 | Terraform-defined AWS deployment with operational drills                                                                                                            | R5        |
| FR-21 | ICHRA policy administration with maker-checker and versioning                                                                                                       | R6        |
| FR-22 | Employer contribution impact simulation showing both affordability views                                                                                            | R6        |
| FR-23 | Enrollment administration and data-steward tooling                                                                                                                  | R6        |
| FR-24 | Audit trail of every state change                                                                                                                                   | R1, R6    |

## Non-functional requirements

- **Correctness:** results are reproducible from recorded rule-set, scenario and data versions.
- **Honesty:** unknown and unsupported components are shown as such, never as zero.
- **Accessibility:** WCAG 2.2 AA is the target. Automated checks run on every page; manual keyboard and screen-reader review is planned for R2.
- **Security:** least-privilege database roles, tenant isolation enforced in the database, and no secrets in the repository or logs.
- **Privacy:** synthetic person data only.
- **Operability:** liveness and readiness are separate, and logs are structured and carry a request ID.
- **Performance:** no targets are set yet. They will be set from measurements of the R1 slice.

## Non-goals

- Submitting applications or enrollments to an Exchange or insurer.
- Medical, legal, tax or insurance advice, or recommending treatment.
- Predicting real procedure prices or a person's real health spending.
- Storing real health information.
- Group health plan administration, payroll, claims processing or ICHRA reimbursement.
