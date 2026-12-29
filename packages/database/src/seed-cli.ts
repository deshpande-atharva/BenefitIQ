import { z } from 'zod';
import { ConfigError, databaseFields, parseConfig } from './config.ts';
import { createKysely, createOwnerPool } from './pools.ts';
import { seed } from './seed.ts';

const schema = z.object({
  ...databaseFields,
  DB_OWNER_PASSWORD: z.string().min(1),
  OIDC_ISSUER: z.url(),
});

try {
  const config = parseConfig(schema, process.env);
  const db = createKysely(createOwnerPool(config));
  try {
    const added = await seed(db, config.OIDC_ISSUER);
    console.log(JSON.stringify({ msg: 'synthetic tenants present', added }));
  } finally {
    await db.destroy();
  }
} catch (error) {
  console.error(error instanceof ConfigError ? error.message : error);
  process.exitCode = 1;
}
