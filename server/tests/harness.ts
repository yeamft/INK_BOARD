import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import postgres from 'postgres';
import { afterAll, inject } from 'vitest';
import { CloudApi } from '../../src/services/cloud/api';
import type { User } from '../../src/services/cloud/contract';
import { createApp } from '../app';
import { DEFAULTS, type Config } from '../config';

export const PASSWORD = 'correct horse battery';
let people = 0;
const cleanups: (() => Promise<void>)[] = [];
afterAll(async () => {
  for (const cleanup of cleanups) await cleanup();
});

/** A server with its own empty database, listening on a free port. */
export async function startServer(overrides: Partial<Config> = {}) {
  const connection = inject('database');
  const name = `test_${Math.random().toString(36).slice(2)}`;
  const admin = postgres({ ...connection, max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${name}`);
  await admin.end();
  const directory = mkdtempSync(join(tmpdir(), 'inkflow-files-'));
  const app = await createApp({
    ...DEFAULTS, database: { ...connection, database: name }, storage: { kind: 'files', directory }, clientDirectory: null, allowHttp: true, authAttempts: 1000, ...overrides,
  });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const sql = postgres({ ...connection, database: name, max: 1 });
  cleanups.push(async () => {
    await sql.end();
    await app.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;

  /** A browser: keeps cookies, and can lose its connection. */
  const browser = () => {
    const state = { online: true, cookie: '', requests: [] as string[], beforeAnswer: null as null | ((path: string) => Promise<void> | void) };
    const send = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
      if (!state.online) throw new TypeError('offline');
      const path = String(input).slice(url.length);
      state.requests.push(`${init.method} ${path}`);
      const response = await fetch(input, { ...init, headers: { ...init.headers as Record<string, string>, cookie: state.cookie } });
      const cookie = response.headers.getSetCookie()[0];
      if (cookie) state.cookie = cookie.split(';')[0];
      await state.beforeAnswer?.(path);
      return response;
    };
    return { state, send, api: new CloudApi(send as typeof fetch, url) };
  };
  const person = async (label = 'Person'): Promise<{ user: User } & ReturnType<typeof browser>> => {
    const b = browser();
    return { ...b, user: await b.api.signUp({ name: label, email: `p${++people}@example.com`, password: PASSWORD }) };
  };
  return { app, url, sql, directory, browser, person };
}

export const status = (work: Promise<unknown>): Promise<number> => work.then(() => 200, (error: { status?: number }) => error.status ?? -1);
