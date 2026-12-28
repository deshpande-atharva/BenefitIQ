# Calculated and filed coverage examples, plan year 2027

Issuers file the three coverage examples from their Summary of Benefits and Coverage in the Plan Attributes file. This report sets them beside the rules engine's results for dataset version 2. Run `pnpm data:compare-examples 2` to rebuild it.

**This is an exploratory check, not a measure of accuracy.** Neither side is a reference: issuers may use other allowed amounts and other readings of the examples, and some filings contradict the plan's own filed terms. The counts must not be quoted as an accuracy percentage.

## Method

- Each plan variant is evaluated for one person with the CMS allowed amounts, in order of service date.
- The deductible, copay and coinsurance are compared. Calculated amounts are rounded as the CMS instructions say: $100 or more to the nearest hundred, and less to the nearest ten.
- A result matches when every component is within one rounding step, which is $10 when both amounts are under $100 and $100 otherwise. Issuers may round before or after they apply a plan's limits.
- A mismatch is explained only when recalculating that same result under a named convention below reproduces every filed component within the tolerance. Conventions are alternative service mappings, version 1.0.0. Only this comparison uses them.
- One set of conventions has to serve all of an issuer's plans for an example: the set that reproduces most of them. A result names only the conventions it needs. Results that the issuer's set does not reproduce stay unexplained, even if another set would reproduce them.
- The list of conventions was written after looking at which changes brought many results into line, so it favors agreement. "Explained" means consistent with the convention. The issuer has not confirmed it.
- Plans whose cost sharing the engine cannot calculate are not compared.

## Results

| Example               | MATCH_WITHIN_TOLERANCE | MISMATCH_EXPLAINED | MISMATCH_UNEXPLAINED | NOT_COMPARED |
| --------------------- | ---------------------- | ------------------ | -------------------- | ------------ |
| cms-having-a-baby     | 169                    | 118                | 70                   | 9            |
| cms-managing-diabetes | 82                     | 111                | 132                  | 41           |
| cms-simple-fracture   | 149                    | 73                 | 103                  | 41           |
| All                   | 400                    | 302                | 305                  | 91           |

By issuer, across the three examples:

| Issuer | MATCH_WITHIN_TOLERANCE | MISMATCH_EXPLAINED | MISMATCH_UNEXPLAINED | NOT_COMPARED |
| ------ | ---------------------- | ------------------ | -------------------- | ------------ |
| 37833  | 120                    | 108                | 48                   | 0            |
| 38345  | 80                     | 98                 | 68                   | 0            |
| 58326  | 63                     | 19                 | 17                   | 0            |
| 79475  | 24                     | 6                  | 2                    | 91           |
| 81413  | 57                     | 64                 | 62                   | 0            |
| 94529  | 56                     | 7                  | 108                  | 0            |

## Explained mismatches

"Named as cause" counts the explained results that need the convention, and a result can need more than one. "Reproduced alone" counts every mismatch that the convention reproduces when it is the only change, whichever set the issuer was given.

| Convention                         | Named as cause | Reproduced alone | Meaning                                                                                                                                                                                                                                  |
| ---------------------------------- | -------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| EDUCATION_AS_VISIT                 | 49             | 6                | Diabetes education is priced as a primary care visit.                                                                                                                                                                                    |
| GENERICS_PREVENTIVE                | 33             | 33               | Generic maintenance drugs are priced as preventive care.                                                                                                                                                                                 |
| INSULIN_AS_BRAND                   | 16             | 3                | Insulin is priced as a preferred brand drug.                                                                                                                                                                                             |
| LIMITED_COST_SHARING_FILED_AS_ZERO | 54             | 54               | The filed amounts are those of the plan's zero cost-sharing variant. A limited cost-sharing variant charges nothing only at an Indian health care provider or with its referral, and the calculation uses the terms for other providers. |
| OBSTETRIC_FEE_INPATIENT            | 0              | 0                | The obstetric fee is priced as an inpatient physician service.                                                                                                                                                                           |
| ONE_COPAY_PER_VISIT                | 45             | 45               | The emergency services of one visit share one copay, and so do the ambulance services of one trip.                                                                                                                                       |
| PRENATAL_TESTS_PREVENTIVE          | 76             | 80               | Prenatal laboratory tests are priced as preventive care.                                                                                                                                                                                 |
| SUPPLIES_AS_DRUGS                  | 40             | 18               | Diabetes supplies are priced as generic drugs.                                                                                                                                                                                           |
| TESTS_PREVENTIVE                   | 0              | 16               | Laboratory tests are priced as preventive care.                                                                                                                                                                                          |
| THERAPY_AS_FACILITY                | 12             | 12               | Physical therapy is priced as outpatient facility care.                                                                                                                                                                                  |
| ULTRASOUNDS_PREVENTIVE             | 24             | 26               | Prenatal ultrasounds are priced as preventive care.                                                                                                                                                                                      |

The CMS instructions apply one copay to all inpatient services of the childbirth example and say nothing about emergency visits. The engine therefore charges each emergency and ambulance service its own copay. Issuers whose results need `ONE_COPAY_PER_VISIT` charge one copay instead.

## Unexplained mismatches

The differences below were checked against every result in the group, and at least one plan in most groups was read line by line beside its filed benefits. In those plans every calculated line followed the filed terms, and no engine error was found. The cause of the difference is still unknown, and the other plans in a group were not read line by line.

| Example               | Issuer | Results | How the filed amounts differ from the calculated ones                                                                                                                                                          |
| --------------------- | ------ | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| cms-having-a-baby     | 37833  | 22      | Filed copays are $300 to $400 lower in 10 results, as if prenatal tests were free, and $30 to $80 higher in 12. In 4 of the 10, coinsurance is higher by the same amount.                                      |
| cms-having-a-baby     | 58326  | 6       | Deductible and copay agree. Filed coinsurance is $200 higher in 3 results and $200 to $1,300 lower in 3.                                                                                                       |
| cms-having-a-baby     | 79475  | 2       | Deductible and copay agree. Filed coinsurance is $700 higher. The only service with coinsurance is the obstetric fee.                                                                                          |
| cms-having-a-baby     | 81413  | 10      | Deductible agrees. Filed copays are $400 to $590 lower, about the laboratory and ultrasound copays, and coinsurance is $100 to $400 higher.                                                                    |
| cms-having-a-baby     | 94529  | 30      | The filed total is lower in every result, by $150 to $580, mostly in coinsurance. Filed amounts are often not rounded to the nearest hundred.                                                                  |
| cms-managing-diabetes | 37833  | 26      | Filed copays are $100 to $800 higher and coinsurance $80 to $400 lower in every result. The filed deductible is $300 lower in 18 and $3,100 higher in 6, about the price of the insulin.                       |
| cms-managing-diabetes | 38345  | 50      | Filed copays are $100 to $500 higher in every result, and in 14 no benefit of the plan has a copay. Filed deductibles differ in both directions.                                                               |
| cms-managing-diabetes | 58326  | 5       | In 3 results the deductible applies to every service in the example, and the filed amount is $150 to $450 below it. The other 2 differ in copay.                                                               |
| cms-managing-diabetes | 81413  | 6       | Filed copays are $300 lower on plans that charge a copay for every service.                                                                                                                                    |
| cms-managing-diabetes | 94529  | 45      | Filed coinsurance is $60 to $450 higher in every result, and copays are higher in 31. In 9 results no benefit of the plan has coinsurance.                                                                     |
| cms-simple-fracture   | 38345  | 18      | Filed copays are $100 to $200 lower in every result, and the deductible is $100 to $400 higher in 16.                                                                                                          |
| cms-simple-fracture   | 58326  | 6       | In 5 results the filed deductible is $100 to $400 lower. In the other, coinsurance is $320 lower.                                                                                                              |
| cms-simple-fracture   | 81413  | 46      | The filed total is $390 to $800 lower in every result. In 26 the filed deductible leaves out emergency care, although the plan files it as due after the deductible.                                           |
| cms-simple-fracture   | 94529  | 33      | The filed total is $110 to $650 lower in 30 results, and in 17 of them the filed deductible leaves out emergency care that the plan files as due after the deductible. In the other 3, copays are $830 higher. |

## Filed examples that contradict the plan's filed terms

These are findings about the filed data, not about the engine. In 66 results the coverage example conflicts with the cost sharing the issuer filed for the same plan. Limits are exceeded only when the excess is larger than rounding can cause.

| Finding                               | Example               | Issuer | Results | Meaning                                                                                                                              |
| ------------------------------------- | --------------------- | ------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| DEDUCTIBLE_ABOVE_PLAN_DEDUCTIBLE      | none                  |        | 0       | The example files a larger deductible than the plan has.                                                                             |
| COPAY_WITHOUT_COPAY_TERMS             | cms-managing-diabetes | 38345  | 14      | The example files a copay, and no benefit of the plan has one.                                                                       |
| COINSURANCE_WITHOUT_COINSURANCE_TERMS | cms-managing-diabetes | 94529  | 9       | The example files coinsurance, and no benefit of the plan has any.                                                                   |
| TOTAL_ABOVE_PLAN_MOOP                 | none                  |        | 0       | The example files more cost sharing than the plan maximum allows.                                                                    |
| EMERGENCY_CARE_LEFT_OUT_OF_DEDUCTIBLE | cms-simple-fracture   | 81413  | 26      | The filed deductible is reproduced only when emergency care skips it, and the plan files emergency care as due after the deductible. |
| EMERGENCY_CARE_LEFT_OUT_OF_DEDUCTIBLE | cms-simple-fracture   | 94529  | 17      | The filed deductible is reproduced only when emergency care skips it, and the plan files emergency care as due after the deductible. |

## Not compared

| Reason                     | Results |
| -------------------------- | ------- |
| ACCUMULATOR_UNCERTAIN      | 10      |
| COMBINATION_UNDEFINED      | 18      |
| DEDUCTIBLE_CONFLICT        | 6       |
| QUANTITY_LIMIT_NOT_MODELED | 82      |
