import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { PostgreSqlContainer } from '@testcontainers/postgresql';

export { inventedCounties, loadInventedPlans } from './invented-plans.ts';

const dockerDir = new URL('../../../docker/', import.meta.url);
const initScripts = ['01-roles.sh', '02-plan-roles.sh', '03-web-role.sh'];

/** Starts the PostgreSQL image and role scripts that docker/compose.yaml uses. */
export async function startDatabase() {
  const compose = await readFile(new URL('compose.yaml', dockerDir), 'utf8');
  const image = /^\s*image: (postgres:\S+)$/m.exec(compose)?.[1];
  if (!image) throw new Error('No postgres image found in docker/compose.yaml');

  const passwords = {
    DB_OWNER_PASSWORD: 'test-owner',
    DB_APP_PASSWORD: 'test-app',
    DB_IMPORTER_PASSWORD: 'test-importer',
    DB_WEB_PASSWORD: 'test-web',
  };
  const container = await new PostgreSqlContainer(image)
    .withDatabase('benefitiq')
    .withUsername('postgres')
    .withPassword('test-superuser')
    .withEnvironment(passwords)
    .withCopyFilesToContainer(
      initScripts.map((name) => ({
        source: fileURLToPath(new URL(`postgres/init/${name}`, dockerDir)),
        target: `/docker-entrypoint-initdb.d/${name}`,
        mode: 0o755,
      })),
    )
    .start();

  return {
    env: {
      DB_HOST: container.getHost(),
      DB_PORT: String(container.getPort()),
      DB_NAME: container.getDatabase(),
      ...passwords,
    },
    stop: async () => {
      await container.stop();
    },
  };
}
