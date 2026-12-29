import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import postgres from 'postgres';
import type { Config } from './config';

/** Finds the installed PostgreSQL programs, which are often not on the PATH. */
function binaries(): string {
  const candidates = [process.env.PG_BIN, ...(process.env.PATH ?? '').split(':')];
  for (const root of ['/usr/lib/postgresql', '/opt/homebrew/opt', '/usr/local/opt']) {
    if (!existsSync(root)) continue;
    const versions = readdirSync(root).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    candidates.push(...versions.map((v) => join(root, v, 'bin')));
  }
  const found = candidates.find((dir) => dir && existsSync(join(dir, 'initdb')) && existsSync(join(dir, 'postgres')));
  if (!found) throw new Error('PostgreSQL is not installed. Install it, or set PG_BIN to the folder that contains initdb.');
  return found;
}

export interface LocalPostgres { readonly connection: Config['database']; stop(): Promise<void> }

/**
 * Runs a private PostgreSQL in `directory`. It listens only on a socket that
 * other users cannot reach, so it neither needs a password nor collides with a
 * PostgreSQL that is already running.
 */
export async function startLocalPostgres(directory: string, { throwaway = false } = {}): Promise<LocalPostgres> {
  const bin = binaries();
  const user = userInfo().username;
  const connection = (host: string) => ({ host, port: 5432, database: 'postgres', user });

  // Another dev server is already using this database: share it.
  const pidFile = join(directory, 'postmaster.pid');
  if (existsSync(pidFile)) {
    const host = readFileSync(pidFile, 'utf8').split('\n')[4]?.trim();
    if (host && await isReady(connection(host))) return { connection: connection(host), stop: async () => {} };
  }

  if (!existsSync(join(directory, 'PG_VERSION'))) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    execFileSync(join(bin, 'initdb'), ['-D', directory, '-U', user, '--auth=trust', '--encoding=UTF8', '--locale=C', ...(throwaway ? ['--no-sync'] : [])], { stdio: 'pipe' });
  }
  // Socket paths are limited to about 100 characters, so it cannot live in the project.
  const host = mkdtempSync(join(tmpdir(), 'inkflow-pg-'));
  const args = ['-D', directory, '-k', host, '-c', 'listen_addresses=', '-c', 'unix_socket_permissions=0700', ...(throwaway ? ['-c', 'fsync=off', '-c', 'full_page_writes=off'] : [])];
  // In development, Ctrl+C should reach the app first so it can finish its work.
  const child = spawn(join(bin, 'postgres'), args, { stdio: ['ignore', 'ignore', 'pipe'], detached: !throwaway });
  let log = '';
  child.stderr.on('data', (chunk: Buffer) => { log = (log + chunk.toString()).slice(-4000); });
  const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
  for (let i = 0; !(await isReady(connection(host))); i++) {
    if (i > 100 || child.exitCode !== null) {
      child.kill('SIGQUIT');
      throw new Error(`PostgreSQL did not start.\n${log}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return {
    connection: connection(host),
    stop: async () => {
      child.kill('SIGINT');
      await exited;
      rmSync(host, { recursive: true, force: true });
      if (throwaway) rmSync(directory, { recursive: true, force: true });
    },
  };
}

async function isReady(options: { host: string; port: number; database: string; user: string }): Promise<boolean> {
  if (!existsSync(join(options.host, `.s.PGSQL.${options.port}`))) return false;
  const client = postgres({ ...options, max: 1, connect_timeout: 2, onnotice: () => {} });
  try {
    await client`select 1`;
    return true;
  } catch {
    return false;
  } finally {
    await client.end({ timeout: 1 });
  }
}

export const throwawayDirectory = (): string => mkdtempSync(join(tmpdir(), 'inkflow-test-'));
