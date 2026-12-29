import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import type { Config } from '../config';
import * as schema from './schema';

export async function connect(database: Config['database']) {
  const options = { max: 10, onnotice: () => {} };
  const client = typeof database === 'string' ? postgres(database, options) : postgres({ ...database, ...options });
  const db = drizzle({ client, schema, casing: 'snake_case' });
  // Works from both server/db/ and the bundled dist-server/.
  const here = fileURLToPath(new URL('.', import.meta.url));
  await migrate(db, { migrationsFolder: `${here}${here.endsWith('/db/') ? '../' : '../server/'}migrations` });
  return { db, close: () => client.end({ timeout: 5 }) };
}

export type Database = Awaited<ReturnType<typeof connect>>['db'];
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
