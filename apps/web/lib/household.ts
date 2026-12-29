import type { MyHouseholdInput, OwnRecordQuery } from '../graphql/generated/graphql';
import { centsFrom } from './format';
import { months } from './months';

type Private = OwnRecordQuery['me']['private'];

export interface DependentDraft {
  readonly relationship: 'SPOUSE' | 'CHILD';
  readonly dateOfBirth: string;
  readonly usesTobacco: boolean;
}

/** The form as text, so that a rejected form keeps what the person typed. */
export interface HouseholdDraft {
  readonly from: string;
  readonly income: string;
  readonly usesTobacco: boolean;
  readonly dependents: readonly DependentDraft[];
}

export interface FieldProblem {
  readonly path: string;
  readonly message: string;
}

export const largestHousehold = 20;

const lastBy = <T extends { readonly from: string }>(history: readonly T[], month: string) =>
  history.findLast(({ from }) => from <= month) ?? history[0];

/** What is on record for a month, in the form's terms. */
export function draftOf(own: Private, month: string): HouseholdDraft {
  const members = lastBy(own.householdMembers, month)?.members ?? [];
  const cents = lastBy(own.householdIncome, month)?.cents ?? '0';
  const digits = cents.padStart(3, '0');
  return {
    from: month,
    income: `${digits.slice(0, -2)}.${digits.slice(-2)}`,
    usesTobacco: members.find(({ relationship }) => relationship === 'SELF')?.usesTobacco ?? false,
    dependents: members.flatMap(({ relationship, dateOfBirth, usesTobacco }) =>
      relationship === 'SELF' ? [] : [{ relationship, dateOfBirth, usesTobacco }],
    ),
  };
}

const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
};

export function readDraft(form: FormData): HouseholdDraft {
  const count = Math.min(Number(text(form, 'dependents')) || 0, largestHousehold);
  return {
    from: text(form, 'from'),
    income: text(form, 'income'),
    usesTobacco: form.has('usesTobacco'),
    dependents: Array.from({ length: count }, (_, index) => {
      const field = (name: string) => `dependents.${String(index)}.${name}`;
      return {
        relationship: text(form, field('relationship')) === 'SPOUSE' ? 'SPOUSE' : 'CHILD',
        dateOfBirth: text(form, field('dateOfBirth')),
        usesTobacco: form.has(field('usesTobacco')),
      };
    }),
  };
}

/** Checks what the API could not even read. Every other rule is the API's. */
export function inputFrom(draft: HouseholdDraft): MyHouseholdInput | FieldProblem[] {
  const problems: FieldProblem[] = [];
  const annualIncomeCents = centsFrom(draft.income);
  if (annualIncomeCents === null)
    problems.push({
      path: 'annualIncomeCents',
      message: 'must be an amount such as 52000 or 52,000.00',
    });
  if (!months.includes(draft.from))
    problems.push({ path: 'from', message: 'must be a month of the list' });
  if (annualIncomeCents === null || problems.length > 0) return problems;
  return {
    from: draft.from,
    annualIncomeCents,
    usesTobacco: draft.usesTobacco,
    dependents: draft.dependents.map((dependent) => ({ ...dependent })),
  };
}
