import { describe, expect, it } from 'vitest';
import type { OwnRecordQuery } from '../../graphql/generated/graphql';
import { choicesQuery, readChoices, scenarios } from '../../lib/choices';
import { centsFrom, dayName, dollars, monthName, percent, words } from '../../lib/format';
import { draftOf, inputFrom, readDraft } from '../../lib/household';
import { readMonth } from '../../lib/months';

describe('amounts and dates', () => {
  it.each([
    ['0', '$0.00'],
    ['5', '$0.05'],
    ['123456', '$1,234.56'],
    ['90071992547409931', '$900,719,925,474,099.31'],
  ])('shows %s cents exactly', (cents, text) => {
    expect(dollars(cents)).toBe(text);
  });

  it.each([
    ['52000', '5200000'],
    [' $52,000.00 ', '5200000'],
    ['0.05', '5'],
    ['52,00', null],
    ['-5', null],
    ['1.5', null],
    ['1e3', null],
    ['', null],
  ])('reads %j as %s', (text, cents) => {
    expect(centsFrom(text)).toBe(cents);
  });

  it('writes months, days, percentages and codes', () => {
    expect(monthName('2027-03-01')).toBe('March 2027');
    expect(dayName('2027-03-09T10:00:00Z')).toBe('March 9, 2027');
    expect(percent('511/5000')).toBe('10.22%');
    expect(percent('1/3')).toBeNull();
    expect(percent('1/1')).toBe('100%');
    expect(words('RATE_OF_PAY')).toBe('Rate of pay');
  });

  it.each([
    [{ month: '2027-04-01' }, '2027-06-15', '2027-04-01'],
    [{ month: '2026-04-01' }, '2027-06-15', '2027-06-01'],
    [{}, '2026-12-28', '2027-01-01'],
    [{}, '2028-02-01', '2027-12-01'],
    [{ month: ['2027-05-01', 'x'] }, '2027-06-15', '2027-05-01'],
  ])('picks the month for %j on %s', (params, today, month) => {
    expect(readMonth(params, new Date(today))).toBe(month);
  });
});

describe('choices in an address', () => {
  const today = new Date('2027-02-03');

  it('returns the same choices from the address it writes', () => {
    const choices = readChoices(
      {
        month: '2027-05-01',
        scenario: ['high-use', 'no-use'],
        multiplier: '3/2',
        decision: 'OPTED_OUT',
        variation: 'SILVER_87',
      },
      today,
    );
    expect(choices.scenarioIds).toEqual(['no-use', 'high-use']);
    const query = new URLSearchParams(choicesQuery(choices));
    const params = Object.fromEntries([...query.keys()].map((name) => [name, query.getAll(name)]));
    expect(readChoices(params, today)).toEqual(choices);
  });

  it('replaces anything unknown with the default', () => {
    expect(
      readChoices(
        { scenario: 'x', multiplier: '9/1', decision: 'x', variation: 'constructor' },
        today,
      ),
    ).toEqual({
      month: '2027-02-01',
      scenarioIds: scenarios.map(({ id }) => id),
      multiplier: '1/1',
      decision: 'ACCEPTED',
      variation: null,
    });
  });
});

describe('household form', () => {
  const own = {
    householdIncome: [
      { from: '2026-01-01', cents: '4000000' },
      { from: '2027-03-01', cents: '5' },
    ],
    householdMembers: [
      {
        from: '2026-01-01',
        members: [
          { relationship: 'SELF', dateOfBirth: '1990-01-01', usesTobacco: true },
          { relationship: 'CHILD', dateOfBirth: '2020-01-01', usesTobacco: false },
        ],
      },
    ],
    residence: [],
  } as unknown as OwnRecordQuery['me']['private'];

  it('starts from what is on record for the month', () => {
    expect(draftOf(own, '2027-02-01')).toEqual({
      from: '2027-02-01',
      income: '40000.00',
      usesTobacco: true,
      dependents: [{ relationship: 'CHILD', dateOfBirth: '2020-01-01', usesTobacco: false }],
    });
    expect(draftOf(own, '2027-03-01').income).toBe('0.05');
  });

  it('sends facts only, whatever else a form contains', () => {
    const form = new FormData();
    for (const [name, value] of [
      ['from', '2027-01-01'],
      ['income', '$52,000'],
      ['dependents', '1'],
      ['dependents.0.relationship', 'SPOUSE'],
      ['dependents.0.dateOfBirth', '1991-02-03'],
      ['dependents.0.usesTobacco', 'on'],
      ['allowanceCents', '999999'],
    ] as const)
      form.set(name, value);
    expect(inputFrom(readDraft(form))).toEqual({
      from: '2027-01-01',
      annualIncomeCents: '5200000',
      usesTobacco: false,
      dependents: [{ relationship: 'SPOUSE', dateOfBirth: '1991-02-03', usesTobacco: true }],
    });
  });

  it('reports what cannot be read', () => {
    const form = new FormData();
    form.set('dependents', '9999');
    const draft = readDraft(form);
    expect(draft.dependents).toHaveLength(20);
    expect(inputFrom(draft)).toEqual([
      expect.objectContaining({ path: 'annualIncomeCents' }),
      expect.objectContaining({ path: 'from' }),
    ]);
  });
});
