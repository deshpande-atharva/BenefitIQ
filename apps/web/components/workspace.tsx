'use client';

import { useEffect, useEffectEvent, useRef, useState, type SyntheticEvent } from 'react';
import { choicesQuery, readChoices, scenarios, type Choices } from '../lib/choices';
import type { WorkerAnswer, WorkerRequest } from '../lib/compare.worker';
import type { ServedComparison, Verification } from '../lib/verification';
import { ChoiceFields } from './choice-fields';
import { ComparisonTables } from './comparison';

/** Where the shown result comes from, and whether the server agrees with it. */
type Standing =
  /** Calculated by the server. */
  | 'served'
  | 'calculating'
  /** Calculated in the browser. The server has not answered yet. */
  | 'checking'
  | 'confirmed'
  /** The two differ. The server's result is shown. */
  | 'different'
  /** The server cannot be asked. */
  | 'unconfirmed'
  /** Nothing could be calculated, so nothing is shown. */
  | 'failed';

const notes: Record<Standing, string> = {
  served: 'Calculated by the server.',
  calculating: 'Calculating with your choices…',
  checking: 'Calculated in your browser. Checking it with the server…',
  confirmed: 'Calculated in your browser. The server calculated the same result.',
  different:
    'Your browser and the server calculated different results. The result of the server is shown, and the difference was recorded.',
  unconfirmed:
    'The server could not check this result, which was calculated in your browser. Do not rely on it until it is checked.',
  failed: 'The comparison cannot be calculated right now. Try again in a few minutes.',
};
const problems: readonly Standing[] = ['different', 'unconfirmed', 'failed'];

class SignedOutError extends Error {}

const json = async (response: Response): Promise<unknown> => {
  if (response.status === 401) throw new SignedOutError('The session has ended');
  if (!response.ok) throw new Error(`The server answered ${String(response.status)}`);
  return response.json();
};

/** Keeps one worker with the inputs of each month that was asked for. */
function useEngine() {
  const worker = useRef<Worker | null>(null);
  const loaded = useRef(new Set<string>());
  useEffect(
    () => () => {
      worker.current?.terminate();
      worker.current = null;
    },
    [],
  );
  return async (id: number, choices: Choices) => {
    if (!worker.current) {
      worker.current = new Worker(new URL('../lib/compare.worker.ts', import.meta.url));
      loaded.current = new Set();
    }
    const engine = worker.current;
    const send = (request: WorkerRequest) => {
      engine.postMessage(request);
    };
    const { month } = choices;
    if (!loaded.current.has(month)) {
      const { data } = (await json(await fetch(`/compare/inputs?month=${month}`))) as {
        data: string | null;
      };
      // Without an offer or plan data the server explains what is missing.
      if (data === null) return null;
      send({ kind: 'inputs', month, data });
      loaded.current.add(month);
    }
    return new Promise<WorkerAnswer['view']>((resolve, reject) => {
      const finish = () => {
        engine.removeEventListener('message', answered);
        engine.removeEventListener('error', failed);
      };
      const answered = ({ data }: MessageEvent<WorkerAnswer>) => {
        if (data.id !== id) return;
        finish();
        if (data.view) resolve(data.view);
        else reject(new Error('The engine refused the choices'));
      };
      const failed = () => {
        finish();
        reject(new Error('The engine did not start'));
      };
      engine.addEventListener('message', answered);
      engine.addEventListener('error', failed);
      send({ kind: 'compare', id, choices });
    });
  };
}

const verify = async (choices: Choices, hash: string) =>
  (await json(
    await fetch('/compare/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ choices: choicesQuery(choices), hash }),
    }),
  )) as Verification;

const choicesIn = (form: HTMLFormElement): Choices => {
  const data = new FormData(form);
  return readChoices(
    Object.fromEntries(
      [...new Set(data.keys())].map((name) => [
        name,
        data.getAll(name).filter((value) => typeof value === 'string'),
      ]),
    ),
  );
};

/** What the selectors of the tables show, where a person has chosen something. */
const shownIn = (tables: HTMLElement): Partial<Record<'show' | 'first' | 'second', string>> =>
  Object.fromEntries(
    (['show', 'first', 'second'] as const).flatMap((name) => {
      const select = tables.querySelector<HTMLSelectElement>(`select[name="${name}"]`);
      const initial = [...(select?.options ?? [])].find((option) => option.defaultSelected);
      return select && select.value !== (initial ?? select.options[0])?.value
        ? [[name, select.value]]
        : [];
    }),
  );

export function Workspace({
  served,
  asked,
  view,
}: {
  served: ServedComparison;
  asked: Choices;
  view: { readonly show: string; readonly first: string; readonly second: string };
}) {
  const [choices, setChoices] = useState(asked);
  const [comparison, setComparison] = useState<ServedComparison | null>(served);
  const [standing, setStanding] = useState<Standing>('served');
  const [shown, setShown] = useState(view);
  const latest = useRef(0);
  const calculate = useEngine();

  const remember = (next: Choices, nextShown: typeof shown) => {
    window.history.replaceState(null, '', `/compare?${choicesQuery(next, nextShown)}`);
  };

  const recalculate = async (next: Choices, nextShown = shown) => {
    latest.current += 1;
    const id = latest.current;
    const isLatest = () => latest.current === id;
    setChoices(next);
    setStanding('calculating');
    remember(next, nextShown);
    try {
      const calculated = await calculate(id, next);
      if (!isLatest()) return;
      if (!calculated) {
        window.location.reload();
        return;
      }
      setComparison({ ...calculated, policy: served.policy } as ServedComparison);
      setStanding('checking');
      try {
        const result = await verify(next, calculated.resultHash);
        if (!isLatest()) return;
        if (!result.match) setComparison(result.comparison);
        setStanding(result.match ? 'confirmed' : 'different');
      } catch (error) {
        if (error instanceof SignedOutError) throw error;
        if (isLatest()) setStanding('unconfirmed');
      }
    } catch (error) {
      if (!isLatest()) return;
      if (error instanceof SignedOutError) {
        // The page itself sends the person to sign in and brings them back to these choices.
        window.location.reload();
        return;
      }
      setComparison(null);
      setStanding('failed');
    }
  };

  // A person can change a field before the script runs, and a browser can restore one.
  const form = useRef<HTMLFormElement>(null);
  const tables = useRef<HTMLDivElement>(null);
  const catchUp = useEffectEvent(() => {
    const nextShown = { ...shown, ...(tables.current ? shownIn(tables.current) : {}) };
    setShown(nextShown);
    const present = form.current ? choicesIn(form.current) : choices;
    if (choicesQuery(present) !== choicesQuery(choices)) void recalculate(present, nextShown);
    else if (choicesQuery(choices, nextShown) !== choicesQuery(choices, shown))
      remember(choices, nextShown);
  });
  useEffect(() => {
    catchUp();
  }, []);

  const changed = ({ currentTarget }: SyntheticEvent<HTMLFormElement>) => {
    void recalculate(choicesIn(currentTarget));
  };
  const show = (change: Partial<typeof shown>) => {
    const next = { ...shown, ...change };
    setShown(next);
    remember(choices, next);
  };

  const isProblem = problems.includes(standing);
  return (
    <>
      <form
        ref={form}
        method="get"
        action="/compare"
        className="choices"
        aria-label="What to compare"
        onChange={changed}
        onSubmit={(event) => {
          // Only here: a change of a checkbox arrives as a click, which this would undo.
          event.preventDefault();
          changed(event);
        }}
      >
        <ChoiceFields choices={asked} />
        <fieldset>
          <legend>Care to compare. With none chosen, all are compared.</legend>
          {scenarios.map(({ id, title }) => (
            <label key={id} className="option">
              <input
                type="checkbox"
                name="scenario"
                value={id}
                defaultChecked={asked.scenarioIds.includes(id)}
              />
              {title}
            </label>
          ))}
        </fieldset>
        <button type="submit">Calculate</button>
      </form>
      <p
        role={isProblem ? 'alert' : 'status'}
        className={isProblem ? 'problem' : 'muted'}
        data-standing={standing}
        data-hash={comparison?.resultHash ?? undefined}
      >
        {notes[standing]}{' '}
        {standing === 'unconfirmed' || standing === 'failed' ? (
          <button type="button" onClick={() => void recalculate(choices)}>
            Try again
          </button>
        ) : null}
      </p>
      {comparison ? (
        <div ref={tables}>
          <ComparisonTables
            comparison={comparison}
            choices={choices}
            shown={shown}
            onShow={show}
            busy={standing === 'calculating'}
          />
        </div>
      ) : null}
    </>
  );
}
