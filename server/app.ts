import { existsSync } from 'node:fs';
import compress from '@fastify/compress';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import serveStatic from '@fastify/static';
import fastify, { LogController, type FastifyInstance } from 'fastify';
import { authRoutes } from './auth/routes';
import { Sessions } from './auth/sessions';
import { assetRoutes } from './boards/assets';
import { changeRoutes } from './boards/changes';
import { memberRoutes } from './boards/members';
import { workspaceRoutes } from './boards/routes';
import { versionRoutes } from './boards/versions';
import type { Config } from './config';
import { connect, type Database } from './db/client';
import { ApiError } from './errors';
import { createBlobStore, type BlobStore } from './storage/blob-store';

export interface Services {
  readonly config: Config;
  readonly db: Database;
  readonly blobs: BlobStore;
  readonly sessions: Sessions;
}

const CSP = {
  // WebAssembly runs the handwriting reader.
  defaultSrc: ["'self'"], scriptSrc: ["'self'", "'wasm-unsafe-eval'"], connectSrc: ["'self'", 'blob:', 'data:'], imgSrc: ["'self'", 'blob:', 'data:'], fontSrc: ["'self'", 'data:'],
  // Radix and Framer Motion position things with inline styles.
  styleSrc: ["'self'", "'unsafe-inline'"], workerSrc: ["'self'", 'blob:'], objectSrc: ["'none'"], baseUri: ["'none'"], formAction: ["'self'"], frameAncestors: ["'none'"],
};

export async function createApp(config: Config, options: { log?: boolean } = {}): Promise<FastifyInstance> {
  const { db, close } = await connect(config.database);
  const services: Services = { config, db, blobs: createBlobStore(config.storage), sessions: new Sessions(db, !config.allowHttp) };
  const app = fastify({ logger: options.log ? { level: 'info' } : false, logController: new LogController({ disableRequestLogging: true }), trustProxy: config.trustProxy });
  app.addHook('onClose', close);

  await app.register(helmet, {
    contentSecurityPolicy: { useDefaults: false, directives: CSP },
    strictTransportSecurity: config.allowHttp ? false : undefined,
  });
  await app.register(cookie);
  await app.register(compress);
  // Per address, and a whole school can share one: someone drawing non-stop needs about 120 a minute.
  await app.register(rateLimit, { max: 6000, timeWindow: 60_000, allowList: (request) => !request.url.startsWith('/api/') });

  // SameSite cookies stop most cross-site requests; this also covers sibling subdomains.
  app.addHook('onRequest', async (request) => {
    const { origin, host } = request.headers;
    if (request.method === 'GET' || request.method === 'HEAD' || origin === undefined) return;
    if (!URL.canParse(origin) || new URL(origin).host !== host) throw new ApiError(403, 'This request came from another site.');
  });

  app.addHook('onSend', async (request, reply) => {
    if (request.url.startsWith('/api/') && !reply.hasHeader('cache-control')) void reply.header('cache-control', 'no-store');
  });

  app.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
    const status = error.statusCode ?? 500;
    if (status < 500) {
      const message = status === 429 ? 'Too many requests. Wait a minute and try again.' : error.message;
      return reply.code(status).send({ message });
    }
    // Details stay in the log. Request bodies are never logged: they hold passwords and private boards.
    if (options.log) request.log.error(error);
    else console.error(error);
    return reply.code(500).send({ message: 'Something went wrong on the server.' });
  });

  for (const routes of [authRoutes, workspaceRoutes, changeRoutes, assetRoutes, memberRoutes, versionRoutes]) routes(app, services);
  app.get('/api/health', async () => ({ ok: true }));

  if (config.clientDirectory) {
    if (!existsSync(config.clientDirectory)) throw new Error('The client is not built. Run `npm run build` first.');
    await app.register(serveStatic, {
      root: config.clientDirectory, cacheControl: false,
      setHeaders: (reply, path) => void reply.header('cache-control', path.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'),
    });
  }
  app.setNotFoundHandler((request, reply) => {
    // Every other address belongs to the client's router.
    if (config.clientDirectory && request.method === 'GET' && !request.url.startsWith('/api/') && !request.url.startsWith('/assets/')) return reply.sendFile('index.html');
    return reply.code(404).send({ message: 'Not found.' });
  });
  return app;
}
