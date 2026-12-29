import type { AddressInfo } from 'node:net';
import { createServer } from 'vite';
import { createApp } from './app';
import { DEFAULTS } from './config';
import { startLocalPostgres } from './local-postgres';

/** `npm run dev`: a private database, the API and Vite in one process. */
const database = process.env.DATABASE_URL ? { connection: process.env.DATABASE_URL, stop: async () => {} } : await startLocalPostgres('.data/postgres');
const app = await createApp({
  ...DEFAULTS, database: database.connection, storage: { kind: 'files', directory: '.data/files' }, clientDirectory: null, allowHttp: true, authAttempts: 100,
});
await app.listen({ port: 0, host: '127.0.0.1' });
const target = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
const before = new Set(process.listeners('SIGTERM'));
const vite = await createServer({ server: { proxy: { '/api': { target, changeOrigin: false } } } });
// Vite would end the process on this signal before the database has stopped.
for (const listener of process.listeners('SIGTERM')) if (!before.has(listener)) process.off('SIGTERM', listener);
await vite.listen();
vite.printUrls();

let stopping = false;
const stop = async (): Promise<void> => {
  if (stopping) return;
  stopping = true;
  await vite.close();
  await app.close();
  await database.stop();
  process.exit(0);
};
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
