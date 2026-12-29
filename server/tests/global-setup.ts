import type { TestProject } from 'vitest/node';
import type { Config } from '../config';
import { startLocalPostgres, throwawayDirectory } from '../local-postgres';

declare module 'vitest' {
  export interface ProvidedContext { database: Exclude<Config['database'], string> }
}

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const { connection, stop } = await startLocalPostgres(throwawayDirectory(), { throwaway: true });
  project.provide('database', connection as Exclude<Config['database'], string>);
  return stop;
}
