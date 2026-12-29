import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '../../app/compare/verify/route';
import { ComparisonDocument, ComparisonHashDocument } from '../../graphql/generated/graphql';
import { UnavailableError } from '../../server/errors';

const { log, ask, session } = vi.hoisted(() => ({
  log: vi.fn(),
  ask: vi.fn(),
  session: { state: 'open' },
}));
vi.mock('../../server/index', () => ({
  getServices: () => ({
    log,
    auth: {
      fromThisSite: ({ headers }: Request) => headers.get('origin') === 'https://here.test',
    },
  }),
}));
vi.mock('../../server/page', () => ({ openSession: () => Promise.resolve({ ...session, ask }) }));

const hash = 'a'.repeat(64);
const post = (body: unknown, origin = 'https://here.test') =>
  POST(
    new Request('https://here.test/compare/verify', {
      method: 'POST',
      headers: { origin },
      body: JSON.stringify(body),
    }),
  );
const choices = 'month=2027-02-01&scenario=no-use&multiplier=1%2F2';

beforeEach(() => {
  vi.resetAllMocks();
  session.state = 'open';
  ask.mockResolvedValue({ myComparison: { resultHash: hash } });
});

describe('the check of a comparison from the browser', () => {
  it('confirms the same hash and sends the API the choices alone', async () => {
    const response = await post({ choices, hash, totalCents: '1' });
    expect(await response.json()).toEqual({ match: true });
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(ask.mock.calls).toEqual([
      [
        ComparisonHashDocument,
        {
          input: {
            month: '2027-02-01',
            scenarioIds: ['no-use'],
            multiplier: '1/2',
            decision: 'ACCEPTED',
            variation: null,
          },
        },
      ],
    ]);
    expect(log).not.toHaveBeenCalled();
  });

  it('records a difference and answers with the result of the server', async () => {
    const response = await post({ choices, hash: 'b'.repeat(64) });
    expect(await response.json()).toEqual({ match: false, comparison: { resultHash: hash } });
    expect(ask).toHaveBeenLastCalledWith(ComparisonDocument, expect.anything());
    expect(log).toHaveBeenCalledTimes(1);
    const [message, error] = log.mock.calls[0] as [string, Error];
    expect(message).toContain('different comparisons');
    expect(error.message).toContain(`browser ${'b'.repeat(64)}, server ${hash}`);
  });

  it('refuses another site, a malformed request and a missing session', async () => {
    expect((await post({ choices, hash }, 'https://evil.test')).status).toBe(403);
    expect((await post({ choices, hash: 'x' })).status).toBe(400);
    session.state = 'signed-out';
    expect((await post({ choices, hash })).status).toBe(401);
    expect(ask).not.toHaveBeenCalled();
  });

  it('confirms nothing when the API does not answer', async () => {
    ask.mockRejectedValue(new UnavailableError('down'));
    expect((await post({ choices, hash })).status).toBe(503);
  });
});
