import { resolve } from 'node:path';
import type { Options } from 'postgres';

export interface Config {
  readonly database: string | Options<Record<string, never>>;
  readonly storage: { readonly kind: 'files'; readonly directory: string }
    | { readonly kind: 's3'; readonly endpoint: string; readonly bucket: string; readonly region: string; readonly accessKeyId: string; readonly secretAccessKey: string };
  /** Built client to serve; `null` when Vite serves it. */
  readonly clientDirectory: string | null;
  /** Session cookies are HTTPS-only unless this is set. */
  readonly allowHttp: boolean;
  /** Set behind a reverse proxy, so rate limits see the visitor's address. */
  readonly trustProxy: boolean;
  /** Sign-in and sign-up attempts per address and minute. */
  readonly authAttempts: number;
  /** Shortest time between automatic versions, in milliseconds. */
  readonly versionInterval: number;
}

export const DEFAULTS = { allowHttp: false, trustProxy: false, authAttempts: 10, versionInterval: 10 * 60_000 } as const;

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Set the ${name} environment variable. See .env.example.`);
  return value;
}

/** Production configuration. */
export function configFromEnv(): Config {
  const { env } = process;
  return {
    ...DEFAULTS,
    database: required('DATABASE_URL'),
    storage: env.S3_BUCKET
      ? {
        kind: 's3', bucket: env.S3_BUCKET, endpoint: required('S3_ENDPOINT'), region: env.S3_REGION ?? 'auto',
        accessKeyId: required('S3_ACCESS_KEY_ID'), secretAccessKey: required('S3_SECRET_ACCESS_KEY'),
      }
      : { kind: 'files', directory: resolve(env.FILES_DIR ?? '.data/files') },
    clientDirectory: resolve('dist'),
    allowHttp: env.ALLOW_HTTP === 'true',
    trustProxy: env.TRUST_PROXY === 'true',
  };
}
