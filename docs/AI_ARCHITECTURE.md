# AI architecture

This document describes BenefitIQ's planned AI product features. None is implemented.

## Purpose

Plan documents are long and their terms interact. The AI layer is an optional narrator. It explains results that the rules engine has already produced and answers questions about a policy document with citations. It never ranks or recommends plans.

## Boundaries

- AI never calculates authoritative money, determines final eligibility, modifies policies, approves reimbursements or submits anything (INV-14).
- Policy claims are shown only when their cited spans support them. Otherwise the assistant abstains (INV-15).
- The core product works with AI disabled (INV-16).
- Only synthetic person data exists, and no real health information is sent to a model API (INV-19).

## Planned roles

| Role               | Input                                 | Output                                   | Cannot                              |
| ------------------ | ------------------------------------- | ---------------------------------------- | ----------------------------------- |
| Intake coordinator | User question and synthetic household | Structured request, clarifying questions | Infer or store health information   |
| Policy researcher  | Versioned SBC corpus                  | Claims with cited spans                  | Answer without evidence             |
| Results explainer  | Rules-engine results                  | Plain-language explanation               | Compute, change or round any number |
| Claim verifier     | Claims and cited spans                | Supported, unsupported or insufficient   | Add new claims                      |

Agents use typed, read-only tools. A person must confirm any step that leads back into the core product, and the core then validates it as it would any other request.

## Verification layers

1. **Structural:** output matches its schema, and every policy claim has a citation.
2. **Reference:** each cited span exists in the stated document version, and quoted text matches it exactly.
3. **Support:** the cited span supports the claim.
4. **Numeric:** every number matches a rules-engine result or a cited span.
5. **Release gate:** claims that fail are withheld. If too little remains, the assistant abstains.

## Evaluation first

The evaluation harness and labelled question set come before any agent. A deterministic baseline and a single-agent baseline follow. The multi-agent design is kept only if it measurably improves on them for claim support, correct abstention, cost and latency. Results will be reported with the dataset version, model version and sample size.

## Operation

Runs will have token, cost, time and step budgets. Progress is checkpointed so that an interrupted run resumes without repeating side effects. The `ModelClient` and `AgentRunExecutor` ports are described in [System architecture](SYSTEM_ARCHITECTURE.md).
