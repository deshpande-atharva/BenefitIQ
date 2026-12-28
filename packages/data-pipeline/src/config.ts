import { isAbsolute, join, relative, resolve } from 'node:path';
import { ConfigError, type Environment } from '@benefitiq/database';
import { planYear } from './sources.ts';

const repository = resolve(import.meta.dirname, '../../..');

export interface DataPaths {
  raw: string;
  profile: string;
  reference: string;
  lcsp: string;
}

export function loadDataPaths(env: Environment): DataPaths {
  const root = env.DATA_DIR;
  if (!root) throw new ConfigError('DATA_DIR is required');
  if (!isAbsolute(root)) throw new ConfigError('DATA_DIR must be an absolute path');
  const inside = relative(repository, resolve(root));
  if (inside === '' || (!inside.startsWith('..') && !isAbsolute(inside))) {
    throw new ConfigError('DATA_DIR must be outside the repository');
  }
  const year = `py${String(planYear)}`;
  return {
    raw: join(root, 'raw', year),
    profile: join(root, 'profile', year),
    reference: join(root, 'reference', year),
    lcsp: join(root, 'raw', 'lcsp'),
  };
}
