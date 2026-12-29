import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { seedTenants, unassignedUser } from '../../src/seed.ts';

it('uses the same people as the identity provider', async () => {
  const file = new URL('../../../../docker/keycloak/benefitiq-realm.json', import.meta.url);
  const realm = JSON.parse(await readFile(file, 'utf8')) as {
    users: { id: string; username: string }[];
  };
  expect(realm.users.map(({ id, username }) => [id, username])).toEqual(
    [...seedTenants.flatMap(({ users }) => users), unassignedUser].map((user) => [
      user.subject,
      user.username,
    ]),
  );
});

it('holds only synthetic people, in the roles each tenant needs', () => {
  for (const { name, users, employees } of seedTenants) {
    for (const label of [name, ...employees.map((item) => item.name)])
      expect(label).toMatch(/\(Synthetic\)$/);
    for (const user of users) {
      expect(user.displayName).toMatch(/\(Synthetic\)$/);
      expect(user.username).toMatch(/@example\.test$/);
    }
    expect(users.map(({ role }) => role)).toEqual([
      'EMPLOYER_ADMIN',
      'EMPLOYER_APPROVER',
      'EMPLOYER_VIEWER',
      ...Array.from({ length: 3 }, () => 'EMPLOYEE'),
    ]);
    expect(employees).toHaveLength(12);
  }
});
