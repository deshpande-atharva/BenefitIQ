import type { ClassSummaryQuery, SafeHarborsQuery } from '../graphql/generated/graphql';
import { harbors, locations, proxies } from '../lib/employer';
import { dayName, dollars, monthName, words } from '../lib/format';
import { Assumptions, Gaps, percentageRow, policyRow, Stamp, StateBadge } from './results';

type SafeHarbors = SafeHarborsQuery['workforceSafeHarbors'];
type Row = SafeHarbors['rows'][number];
type Result = Row['results'][number];

const stateNames: Record<Result['state'], string> = {
  MET: 'Met',
  NOT_MET: 'Not met',
  NOT_APPLICABLE: 'Not applicable',
  UNKNOWN: 'Unknown',
  UNSUPPORTED: 'Not calculated',
};

const Meanings = () => (
  <dl>
    <dt>Not applicable</dt>
    <dd>The rule does not cover this employee or this employer. It is neither met nor not met.</dd>
    <dt>Unknown</dt>
    <dd>Something needed for the test is missing. It does not count as met or as not met.</dd>
  </dl>
);

function HarborHeadings({ first }: { first: readonly string[] }) {
  return (
    <thead>
      <tr>
        {first.map((name) => (
          <th key={name} scope="col" rowSpan={2}>
            {name}
          </th>
        ))}
        {proxies.map(([proxy, name]) => (
          <th key={proxy} scope="colgroup" colSpan={locations.length}>
            {name}
          </th>
        ))}
      </tr>
      <tr>
        {harbors.map(({ proxy, location, locationName }) => (
          <th key={`${proxy} ${location}`} scope="col">
            {locationName}
          </th>
        ))}
      </tr>
    </thead>
  );
}

const Missing = ({ result }: { result: Pick<SafeHarbors, 'state' | 'gaps'> }) => (
  <div className="notice">
    <p>
      There is no result for this month. <StateBadge state={result.state} />
    </p>
    <Gaps gaps={result.gaps} />
  </div>
);

export function SafeHarborTable({ result }: { result: SafeHarbors }) {
  return (
    <>
      <p className="notice">{result.notice}</p>
      {result.state !== 'KNOWN' ? (
        <Missing result={result} />
      ) : (
        <>
          <Meanings />
          <div className="scroll" role="region" aria-labelledby="harbors-caption" tabIndex={0}>
            <table>
              <caption id="harbors-caption">
                Safe harbors in {monthName(result.month)} for each employee, by name of the income
                measure and by location. Each one is a separate test.
              </caption>
              <HarborHeadings first={['Employee', 'Class', 'Allowance for the employee alone']} />
              <tbody>
                {result.rows.map((row) => (
                  <HarborRow key={row.employee.id} row={row} />
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <Stamp rows={[policyRow(result.policy)]} />
    </>
  );
}

function HarborRow({ row: { employee, className, selfOnlyMonthly, results } }: { row: Row }) {
  return (
    <tr>
      <th scope="row">{employee.name}</th>
      <td>{className ?? 'No class fits'}</td>
      <td className="amount">
        {selfOnlyMonthly === null ? 'Not offered' : dollars(selfOnlyMonthly)}
      </td>
      {results.length === 0 ? (
        <td colSpan={harbors.length} className="muted">
          No test, because the employee is not offered the ICHRA in this month.
        </td>
      ) : (
        harbors.map(({ proxy, proxyName, location, locationName }) => {
          const result = results.find(
            (item) => item.proxy === proxy && item.locationBasis === location,
          );
          return (
            <td key={`${proxy} ${location}`}>
              {result ? (
                <HarborCell
                  result={result}
                  name={`${employee.name}, ${proxyName}, ${locationName.toLowerCase()}`}
                />
              ) : (
                'Not tested'
              )}
            </td>
          );
        })
      )}
    </tr>
  );
}

const optional = (cents: string | null) => (cents === null ? null : dollars(cents));

function HarborCell({ result, name }: { result: Result; name: string }) {
  const { stamp } = result;
  return (
    <>
      <span className={`state state-${result.state.toLowerCase().replace('_', '-')}`}>
        {stateNames[result.state]}
      </span>
      <details>
        <summary>
          Details<span className="visually-hidden"> for {name}</span>
        </summary>
        {result.explanation ? <p>{result.explanation}</p> : null}
        {result.gaps.length > 0 ? <Gaps gaps={result.gaps} /> : null}
        <Stamp
          rows={[
            ['Lowest-cost silver premium', optional(result.lcspMonthly)],
            ['Allowance', optional(result.allowanceMonthly)],
            ['Employee’s required contribution', optional(result.requiredContributionMonthly)],
            ['Highest contribution that meets it', optional(result.highestPassingMonthly)],
          ]}
        />
        {result.assumptions.length > 0 ? <Assumptions items={result.assumptions} /> : null}
        {stamp ? (
          <Stamp
            rows={[
              ['Test', result.label],
              [
                'Premium source',
                stamp.lcsp
                  ? `${stamp.lcsp.label}, ${String(stamp.lcsp.planYear)}, published ${dayName(stamp.lcsp.publishedOn)}, table ${stamp.lcsp.tableVersionId}`
                  : null,
              ],
              ['Premium month', monthName(stamp.premiumMonth)],
              percentageRow(stamp.percentage),
              [
                'Location',
                [
                  words(stamp.location.basis),
                  stamp.location.countyFips ? `county ${stamp.location.countyFips}` : null,
                  stamp.location.ratingArea
                    ? `rating area ${String(stamp.location.ratingArea)}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(', '),
              ],
              ['Age', `${String(stamp.age.age)} on ${dayName(stamp.age.on)}`],
              ['Income measure', stamp.proxySource],
              ['Wages', stamp.wages ? words(stamp.wages) : null],
              ['In effect', `${dayName(stamp.effectiveFrom)} to ${dayName(stamp.effectiveTo)}`],
              ['Rule', stamp.source],
              ['Engine', `${stamp.engineVersion}, parameters ${stamp.parameterVersion}`],
            ]}
          />
        ) : null}
      </details>
    </>
  );
}

export function ClassSummaryTable({ result }: { result: ClassSummaryQuery['classSummary'] }) {
  return (
    <>
      <p className="notice">{result.notice}</p>
      {result.state !== 'KNOWN' ? (
        <Missing result={result} />
      ) : (
        <>
          <p>Every employee who is offered the ICHRA is in exactly one count of each column.</p>
          <Meanings />
          <div className="scroll" role="region" aria-labelledby="classes-caption" tabIndex={0}>
            <table>
              <caption id="classes-caption">
                Employees by class and safe harbor in {monthName(result.month)}
              </caption>
              <HarborHeadings first={['Class', 'Employees', 'Offered the ICHRA']} />
              <tbody>
                {result.classes.map((item) => (
                  <tr key={item.className ?? ''}>
                    <th scope="row">{item.className ?? 'No class fits'}</th>
                    <td className="amount">{item.employees}</td>
                    <td className="amount">{item.offered}</td>
                    {harbors.map(({ proxy, location }) => {
                      const counts = item.counts.find(
                        (count) => count.proxy === proxy && count.locationBasis === location,
                      );
                      return (
                        <td key={`${proxy} ${location}`}>
                          {counts && item.offered > 0 ? (
                            <ul className="counts">
                              <li>{counts.met} met</li>
                              <li>{counts.notMet} not met</li>
                              <li>{counts.notApplicable} not applicable</li>
                              <li>{counts.unknown} unknown</li>
                            </ul>
                          ) : (
                            'Nobody is offered it'
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <Stamp rows={[policyRow(result.policy)]} />
    </>
  );
}
