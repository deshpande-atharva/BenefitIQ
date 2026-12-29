import { createHash, randomBytes } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { UnavailableError } from './errors';
import { tokensSchema, type Tokens } from './provider';
import { seal, unseal } from './seal';

export const sessionLifetimeSeconds = 8 * 60 * 60;

const idPattern = /^[\w-]{43}$/;
const hashOf = (id: string) => createHash('sha256').update(id).digest();
const purposeOf = (hash: Buffer) => `session:${hash.toString('hex')}`;

/** Keeps provider tokens in the database. Only the hash of a session id is stored. */
export function createSessionStore(pool: Pool, key: Buffer) {
  const attempt = async <T>(work: () => Promise<T>): Promise<T> => {
    try {
      return await work();
    } catch (error) {
      throw new UnavailableError('The session database is unavailable', { cause: error });
    }
  };

  const read = async (client: Pool | PoolClient, id: string, lock: boolean) => {
    if (!idPattern.test(id)) return null;
    const hash = hashOf(id);
    const { rows } = await client.query<{ sealed_tokens: Buffer }>(
      `SELECT sealed_tokens FROM auth.session
        WHERE id_hash = $1 AND expires_at > now() ${lock ? 'FOR UPDATE' : ''}`,
      [hash],
    );
    const tokens = tokensSchema.safeParse(
      rows[0] ? unseal(key, purposeOf(hash), rows[0].sealed_tokens) : null,
    );
    return tokens.success ? tokens.data : null;
  };

  return {
    /** Every sign-in gets a new random id, which nothing the browser sent can influence. */
    create: (tokens: Tokens): Promise<string> =>
      attempt(async () => {
        const id = randomBytes(32).toString('base64url');
        const hash = hashOf(id);
        await pool.query('DELETE FROM auth.session WHERE expires_at <= now()');
        await pool.query(
          `INSERT INTO auth.session (id_hash, sealed_tokens, expires_at)
           VALUES ($1, $2, now() + make_interval(secs => $3))`,
          [hash, seal(key, purposeOf(hash), tokens), sessionLifetimeSeconds],
        );
        return id;
      }),

    find: (id: string): Promise<Tokens | null> => attempt(() => read(pool, id, false)),

    remove: (id: string): Promise<void> =>
      attempt(async () => {
        await pool.query('DELETE FROM auth.session WHERE id_hash = $1', [hashOf(id)]);
      }),

    /**
     * Replaces the tokens while the row is locked. A refresh token works once, so two requests of
     * one session must not both use it. The second one sees the tokens that the first one stored.
     */
    async replace(id: string, next: (current: Tokens) => Promise<Tokens>): Promise<Tokens | null> {
      const client = await attempt(() => pool.connect());
      let broken = false;
      try {
        await attempt(() => client.query('BEGIN'));
        const current = await attempt(() => read(client, id, true));
        const tokens = current && (await next(current));
        if (tokens && tokens !== current) {
          const hash = hashOf(id);
          const sealed = seal(key, purposeOf(hash), tokens);
          await attempt(() =>
            client.query('UPDATE auth.session SET sealed_tokens = $2 WHERE id_hash = $1', [
              hash,
              sealed,
            ]),
          );
        }
        await attempt(() => client.query('COMMIT'));
        return tokens;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {
          broken = true;
        });
        throw error;
      } finally {
        client.release(broken);
      }
    },
  };
}

export type SessionStore = ReturnType<typeof createSessionStore>;
