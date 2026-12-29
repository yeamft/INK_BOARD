import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from './app';
import { DEFAULTS } from './config';
import { startLocalPostgres, throwawayDirectory } from './local-postgres';

/** The production build with an empty database that disappears afterwards. */
const database = await startLocalPostgres(throwawayDirectory(), { throwaway: true });
const files = mkdtempSync(join(tmpdir(), 'inkflow-files-'));
const app = await createApp({
  ...DEFAULTS, database: database.connection, storage: { kind: 'files', directory: files }, clientDirectory: join(process.cwd(), 'dist'), allowHttp: true, authAttempts: 1000,
});
await app.listen({ port: Number(process.env.PORT ?? 4173), host: 'localhost' });
const stop = async (): Promise<void> => {
  await app.close();
  await database.stop();
  rmSync(files, { recursive: true, force: true });
  process.exit(0);
};
process.once('SIGINT', () => void stop());
process.once('SIGTERM', () => void stop());
