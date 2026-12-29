import type { ScopedDatabase } from '@benefitiq/database/runtime';
import type { EmployeeResolvers } from './generated.ts';
import { encodeId } from './ids.ts';

/** Every column an employer may see, and nothing of the private record. */
export const selectEmployees = (trx: ScopedDatabase) =>
  trx
    .selectFrom('app.employee')
    .select([
      'id',
      'name',
      'classes',
      'employment',
      'worksites',
      'pay_kind',
      'pay',
      'annual_wages',
      'date_of_birth',
      'hired_on',
      'ichra_effective_on',
      'dependent_count',
      'home_of_record',
    ])
    .orderBy('name')
    .orderBy('id');

export type EmployeeRow = Awaited<
  ReturnType<ReturnType<typeof selectEmployees>['execute']>
>[number];

export const amounts = (periods: readonly { readonly from: string; readonly value: string }[]) =>
  periods.map(({ from, value }) => ({ from, cents: value }));

export const employeeFields: EmployeeResolvers = {
  id: (row) => encodeId('employee', row.id),
  employment: (row) => row.employment.map(({ from, value }) => ({ from, ...value })),
  worksites: (row) =>
    row.worksites.map(({ from, value }) => ({
      from,
      name: value?.name ?? null,
      countyFips: value?.countyFips ?? null,
    })),
  payKind: (row) => row.pay_kind,
  pay: (row) => amounts(row.pay),
  annualWages: (row) => row.annual_wages,
  dateOfBirth: (row) => row.date_of_birth,
  dependentCount: (row) => row.dependent_count.map(({ from, value }) => ({ from, count: value })),
  homeOfRecord: (row) => row.home_of_record.map(({ from, value }) => ({ from, ...value })),
};
