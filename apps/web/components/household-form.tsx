'use client';

import { useActionState, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { saveHousehold, type Saved } from '../app/household/actions';
import { monthName } from '../lib/format';
import {
  largestHousehold,
  type DependentDraft,
  type FieldProblem,
  type HouseholdDraft,
} from '../lib/household';
import { AffordabilityResult, OfferTerms } from './offer';

const messages = {
  rejected: 'Nothing was saved. Correct the fields below and save again.',
  unavailable: 'Nothing is known to be saved, because the server did not answer. Try again.',
  refused: 'Nothing was saved, because the request came from another site.',
};

const labels: Readonly<Record<string, string>> = {
  annualIncomeCents: 'Yearly household income',
  from: 'Month',
  dependents: 'Dependents',
  dateOfBirth: 'Date of birth',
  relationship: 'Relationship',
};

/** The problem at a field, tied to it so that a screen reader reads both. */
function ProblemAt({ id, problem }: { id: string; problem: FieldProblem | undefined }) {
  return problem ? (
    <span id={id} className="field-problem">
      {labels[problem.path.split('.').at(-1) ?? ''] ?? 'This field'} {problem.message}.
    </span>
  ) : null;
}

const never = () => () => undefined;
/** False until the script of the page runs. A button that needs it stays disabled until then. */
const useScripted = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );

export function HouseholdForm({ draft }: { draft: HouseholdDraft }) {
  const first: Saved = { state: 'new', draft, problems: [], result: null, attempt: 0 };
  const [saved, save, saving] = useActionState(saveHousehold, first);
  const outcome = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (saved.attempt > 0) outcome.current?.focus();
  }, [saved.attempt]);
  return (
    <>
      <div ref={outcome} tabIndex={-1}>
        {saved.state === 'saved' ? (
          <p role="status" className="notice">
            Saved from {monthName(saved.draft.from)} on. The results below use the new facts.
          </p>
        ) : saved.state === 'new' ? null : (
          <div role="alert" className="problem">
            <p>{messages[saved.state]}</p>
            {saved.problems.length > 0 ? (
              <ul>
                {saved.problems.map(({ path, message }) => (
                  <li key={`${path} ${message}`}>
                    {labels[path.split('.').at(-1) ?? ''] ?? path} {message}.
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        )}
      </div>
      {/* A new key fills the fields again with what was sent, which React would otherwise clear. */}
      <Fields key={saved.attempt} saved={saved} action={save} saving={saving} />
      {saved.result ? (
        <>
          <AffordabilityResult result={saved.result.affordability} month={saved.draft.from} />
          <OfferTerms offer={saved.result.offer} />
          <p>
            Your household changes the premium tax credit test and your premiums. It does not change
            the allowance, which follows your employer’s record.
          </p>
        </>
      ) : null}
    </>
  );
}

function Fields({
  saved,
  action,
  saving,
}: {
  saved: Saved;
  action: (form: FormData) => void;
  saving: boolean;
}) {
  const { draft, problems } = saved;
  const [rows, setRows] = useState(() =>
    draft.dependents.map((dependent, key) => ({ key, dependent })),
  );
  const scripted = useScripted();
  const added = useRef<HTMLSelectElement>(null);
  const [focusNew, setFocusNew] = useState(false);
  useEffect(() => {
    if (focusNew) added.current?.focus();
  }, [focusNew, rows.length]);
  const at = (path: string) => problems.find((problem) => problem.path === path);
  const describe = (path: string) =>
    at(path) ? { 'aria-invalid': true, 'aria-describedby': `${path}-problem` } : {};
  const blank: DependentDraft = { relationship: 'CHILD', dateOfBirth: '', usesTobacco: false };
  return (
    <form action={action} className="stacked">
      <input type="hidden" name="from" value={draft.from} />
      <input type="hidden" name="dependents" value={rows.length} />
      <p>These facts apply from {monthName(draft.from)} on. Earlier months stay as they are.</p>
      <div>
        <label htmlFor="income">Yearly household income, in dollars</label>
        <input
          id="income"
          name="income"
          inputMode="decimal"
          autoComplete="off"
          defaultValue={draft.income}
          {...describe('annualIncomeCents')}
        />
        <ProblemAt id="annualIncomeCents-problem" problem={at('annualIncomeCents')} />
      </div>
      <label className="option">
        <input type="checkbox" name="usesTobacco" defaultChecked={draft.usesTobacco} />I use tobacco
      </label>
      <ProblemAt id="dependents-problem" problem={at('dependents')} />
      {rows.map(({ key, dependent }, index) => {
        const path = (name: string) => `dependents.${String(index)}.${name}`;
        return (
          <fieldset key={key}>
            <legend>Dependent {index + 1}</legend>
            <label htmlFor={path('relationship')}>Relationship</label>
            <select
              id={path('relationship')}
              name={path('relationship')}
              defaultValue={dependent.relationship}
              ref={index === rows.length - 1 ? added : null}
            >
              <option value="SPOUSE">Spouse</option>
              <option value="CHILD">Child</option>
            </select>
            <label htmlFor={path('dateOfBirth')}>Date of birth</label>
            <input
              id={path('dateOfBirth')}
              name={path('dateOfBirth')}
              type="date"
              defaultValue={dependent.dateOfBirth}
              {...describe(path('dateOfBirth'))}
            />
            <ProblemAt id={`${path('dateOfBirth')}-problem`} problem={at(path('dateOfBirth'))} />
            <label className="option">
              <input
                type="checkbox"
                name={path('usesTobacco')}
                defaultChecked={dependent.usesTobacco}
              />
              Uses tobacco
            </label>
            <button
              type="button"
              className="quiet"
              disabled={!scripted}
              onClick={() => {
                setFocusNew(false);
                setRows(rows.filter((row) => row.key !== key));
                document.getElementById('add-dependent')?.focus();
              }}
            >
              Remove dependent {index + 1}
            </button>
          </fieldset>
        );
      })}
      <div className="actions">
        <button
          id="add-dependent"
          type="button"
          className="quiet"
          disabled={!scripted || rows.length >= largestHousehold - 1}
          onClick={() => {
            setFocusNew(true);
            setRows([
              ...rows,
              { key: Math.max(-1, ...rows.map((row) => row.key)) + 1, dependent: blank },
            ]);
          }}
        >
          Add a dependent
        </button>
        <button type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Save and recalculate'}
        </button>
      </div>
    </form>
  );
}
