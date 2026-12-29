import { createHash } from 'node:crypto';
import { and, eq, inArray, notExists } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { assetIdSchema, idSchema } from '../../src/services/cloud/contract';
import type { Services } from '../app';
import type { Transaction } from '../db/client';
import { assets, boardAssets, boards } from '../db/schema';
import { ApiError, notFound, parse } from '../errors';
import type { BlobStore } from '../storage/blob-store';
import { requireRole } from './access';

const MAX_SIZE = 30 * 2 ** 20;
/** Judged by content, never by what the client claims. */
const SIGNATURES: readonly [type: string, matches: (b: Buffer) => boolean][] = [
  ['image/png', (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  ['image/jpeg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['image/gif', (b) => /^GIF8[79]a/.test(b.toString('latin1', 0, 6))],
  ['image/webp', (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP'],
];

/** Deletes boards for good, with the pictures that no other board uses. */
export async function deleteBoards(tx: Transaction, blobs: BlobStore, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  const used = await tx.selectDistinct({ id: boardAssets.assetId }).from(boardAssets).where(inArray(boardAssets.boardId, [...ids]));
  await tx.delete(boards).where(inArray(boards.id, [...ids]));
  if (used.length === 0) return;
  const orphans = await tx.delete(assets).where(and(
    inArray(assets.id, used.map((a) => a.id)),
    notExists(tx.select().from(boardAssets).where(eq(boardAssets.assetId, assets.id))),
  )).returning({ id: assets.id });
  // Before the commit: the row lock keeps a simultaneous upload of the same picture waiting.
  for (const { id } of orphans) await blobs.delete(id);
}

export function assetRoutes(app: FastifyInstance, { db, blobs, sessions }: Services): void {
  app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: MAX_SIZE }, (_request, body, done) => done(null, body));

  app.put<{ Params: { id: string; asset: string } }>('/api/boards/:id/assets/:asset', { bodyLimit: MAX_SIZE }, async (request, reply) => {
    const user = await sessions.require(request, reply);
    const [boardId, assetId] = [parse(idSchema, request.params.id), parse(assetIdSchema, request.params.asset)];
    await requireRole(db, user.id, boardId, 'editor');
    const data = request.body;
    if (!Buffer.isBuffer(data)) throw new ApiError(415, 'Send the picture as application/octet-stream.');
    if (createHash('sha256').update(data).digest('hex').slice(0, 32) !== assetId) throw new ApiError(400, 'The picture was damaged on the way.');
    const type = SIGNATURES.find(([, matches]) => matches(data))?.[0];
    if (!type) throw new ApiError(415, 'Only PNG, JPEG, GIF and WebP pictures can be stored.');
    await db.transaction(async (tx) => {
      // The no-op update locks an existing row against `deleteBoards`.
      await tx.insert(assets).values({ id: assetId, type, size: data.length }).onConflictDoUpdate({ target: assets.id, set: { size: data.length } });
      await tx.insert(boardAssets).values({ boardId, assetId }).onConflictDoNothing();
      await blobs.put(assetId, data, type);
    });
    return reply.code(204).send();
  });

  app.get<{ Params: { id: string; asset: string } }>('/api/boards/:id/assets/:asset', async (request, reply) => {
    const user = await sessions.require(request, reply);
    const [boardId, assetId] = [parse(idSchema, request.params.id), parse(assetIdSchema, request.params.asset)];
    await requireRole(db, user.id, boardId, 'viewer');
    const [asset] = await db.select({ type: assets.type }).from(boardAssets).innerJoin(assets, eq(assets.id, boardAssets.assetId))
      .where(and(eq(boardAssets.boardId, boardId), eq(boardAssets.assetId, assetId)));
    const data = asset && await blobs.get(assetId);
    if (!data) throw notFound('picture');
    return reply.type(asset.type).header('cache-control', 'private, max-age=31536000, immutable').send(data);
  });
}
