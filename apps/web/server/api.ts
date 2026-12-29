import { z } from 'zod';
import { RefusedError, UnavailableError } from './errors';

const answerSchema = z.object({
  data: z.unknown(),
  errors: z
    .array(z.object({ extensions: z.object({ code: z.string().optional() }).optional() }))
    .optional(),
});

/** Asks the API as the signed-in user. The API decides what the user may see. */
export function createApi(url: string) {
  return async <T extends z.ZodType>(
    accessToken: string,
    query: string,
    schema: T,
  ): Promise<z.output<T>> => {
    let status: number;
    let body: unknown;
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ query }),
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(5_000),
      });
      status = response.status;
      body = await response.json();
    } catch (error) {
      throw new UnavailableError('The API is unavailable', { cause: error });
    }
    if (status === 401) throw new RefusedError('The API refused the token');
    const answer = answerSchema.safeParse(body);
    const codes = answer.data?.errors?.map(({ extensions }) => extensions?.code) ?? [];
    if (codes.includes('FORBIDDEN') || codes.includes('UNAUTHENTICATED'))
      throw new RefusedError('The API refused the operation');
    const data = schema.safeParse(answer.data?.data);
    if (codes.length > 0 || !data.success)
      throw new UnavailableError(`The API gave no usable answer (${String(status)})`);
    return data.data;
  };
}

export type Api = ReturnType<typeof createApi>;
