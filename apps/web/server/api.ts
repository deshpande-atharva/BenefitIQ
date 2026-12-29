import { z } from 'zod';
import type { TypedDocumentString } from '../graphql/generated/graphql';
import { InputError, RefusedError, UnavailableError } from './errors';

const answerSchema = z.object({
  data: z.record(z.string(), z.unknown()).nullish(),
  errors: z
    .array(
      z.object({
        message: z.string().optional(),
        extensions: z.object({ code: z.string().optional() }).optional(),
      }),
    )
    .optional(),
});

/**
 * Asks the API as the signed-in user. The API decides what the user may see. Only the hash of the
 * operation is sent, because the API runs none but the listed ones.
 */
export function createApi(url: string) {
  return async <Result, Variables>(
    accessToken: string,
    operation: TypedDocumentString<Result, Variables>,
    variables: Variables,
  ): Promise<Result> => {
    const sha256Hash = String(operation.__meta__?.hash).replace(/^sha256:/, '');
    let status: number;
    let body: unknown;
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({
          variables,
          extensions: { persistedQuery: { version: 1, sha256Hash } },
        }),
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(15_000),
      });
      status = response.status;
      body = await response.json();
    } catch (error) {
      throw new UnavailableError('The API is unavailable', { cause: error });
    }
    if (status === 401) throw new RefusedError('The API refused the token');
    const { data: answer } = answerSchema.safeParse(body);
    const errors = answer?.errors ?? [];
    const codes = errors.map(({ extensions }) => extensions?.code);
    if (codes.includes('FORBIDDEN') || codes.includes('UNAUTHENTICATED'))
      throw new RefusedError('The API refused the operation');
    if (codes.includes('BAD_USER_INPUT'))
      throw new InputError(errors[0]?.message ?? 'The API refused a choice');
    if (errors.length > 0 || !answer?.data)
      throw new UnavailableError(`The API gave no usable answer (${String(status)})`);
    // The operation and this type were generated from the schema that the API runs.
    return answer.data as Result;
  };
}

export type Api = ReturnType<typeof createApi>;
