import { z } from 'zod';
import type { Api } from './api';

const roles = ['EMPLOYER_ADMIN', 'EMPLOYER_APPROVER', 'EMPLOYER_VIEWER', 'EMPLOYEE'] as const;

const viewerSchema = z.object({
  viewer: z.object({
    user: z.object({ displayName: z.string() }),
    tenant: z.object({ name: z.string() }).nullable(),
    role: z.enum(roles).nullable(),
  }),
});

const cents = z.string().regex(/^\d+$/);
const since = <T extends z.ZodRawShape>(shape: T) =>
  z.array(z.object({ from: z.iso.date(), ...shape }));

const ownSchema = z.object({
  me: z.object({
    employee: z.object({ name: z.string(), classes: z.array(z.string()) }),
    private: z.object({
      householdIncome: since({ cents }),
      householdMembers: since({
        members: z.array(
          z.object({
            relationship: z.enum(['SELF', 'SPOUSE', 'CHILD']),
            dateOfBirth: z.iso.date(),
            usesTobacco: z.boolean(),
          }),
        ),
      }),
      residence: since({ countyFips: z.string(), zipCode: z.string().nullable() }),
    }),
  }),
});

export type OwnRecord = z.infer<typeof ownSchema>['me'];

export async function loadAccount(api: Api, accessToken: string) {
  const { viewer } = await api(
    accessToken,
    '{ viewer { user { displayName } tenant { name } role } }',
    viewerSchema,
  );
  if (viewer.role !== 'EMPLOYEE') return { viewer, own: null };
  const { me } = await api(
    accessToken,
    `{ me {
      employee { name classes }
      private {
        householdIncome { from cents }
        householdMembers { from members { relationship dateOfBirth usesTobacco } }
        residence { from countyFips zipCode }
      }
    } }`,
    ownSchema,
  );
  return { viewer, own: me };
}
