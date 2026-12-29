import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import { and, count, desc, eq, inArray, isNotNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { idSchema, versionSchema, type VersionInfo, type VersionKind } from '../../src/services/cloud/contract';
import type { Background, InkElement } from '../../src/types/document';
import { createId } from '../../src/utils/id';
import type { Services } from '../app';
import type { Transaction } from '../db/client';
import { boards, elements, users, versions } from '../db/schema';
import { notFound, parse } from '../errors';
import { lockBoard, requireRole } from './access';
import { nextUpdatedAt, writeElements } from './elements';

const [zip, unzip] = [promisify(gzip), promisify(gunzip)];
const KEEP_AUTOMATIC = 100;

export interface VersionContent { readonly name: string; readonly background: Background; readonly elements: readonly InkElement[] }
type Board = typeof boards.$inferSelect;

async function read(tx: Transaction, board: Board): Promise<VersionContent> {
  const rows = await tx.select({ data: elements.data }).from(elements).where(and(eq(elements.boardId, board.id), isNotNull(elements.data)));
  return { name: board.name, background: board.background, elements: rows.map((r) => r.data!) };
}

/** Records the board as it is now. */
export async function snapshot(tx: Transaction, board: Board, kind: VersionKind, authorId: string | null, name: string | null = null): Promise<void> {
  const content = await read(tx, board);
  await tx.insert(versions).values({
    id: createId(), boardId: board.id, kind, name, authorId, editedAt: board.updatedAt, elementCount: content.elements.length,
    content: await zip(JSON.stringify(content)),
  });
  if (kind === 'named') return;
  const old = await tx.select({ id: versions.id }).from(versions).where(and(eq(versions.boardId, board.id), eq(versions.kind, kind)))
    .orderBy(desc(versions.createdAt)).offset(KEEP_AUTOMATIC);
  if (old.length > 0) await tx.delete(versions).where(inArray(versions.id, old.map((v) => v.id)));
}

/**
 * Called before a change is applied. Keeps the state from before a new burst of
 * work, and from before most of a board is deleted.
 */
export async function snapshotIfDue(tx: Transaction, board: Board, deleting: number, interval: number): Promise<void> {
  const [{ size }] = await tx.select({ size: count() }).from(elements).where(and(eq(elements.boardId, board.id), isNotNull(elements.data)));
  if (size === 0) return;
  const [latest] = await tx.select({ at: versions.createdAt }).from(versions).where(eq(versions.boardId, board.id)).orderBy(desc(versions.createdAt)).limit(1);
  const since = Date.now() - (latest?.at ?? board.storedAt).getTime();
  if (since >= interval || deleting > size / 2) await snapshot(tx, board, 'auto', null);
}

type Params = { Params: { id: string; version: string } };

export function versionRoutes(app: FastifyInstance, { db, sessions }: Services): void {
  app.get<Params>('/api/boards/:id/versions', async (request, reply) => {
    const user = await sessions.require(request, reply);
    const boardId = parse(idSchema, request.params.id);
    await requireRole(db, user.id, boardId, 'editor');
    const list: VersionInfo[] = await db.select({
      id: versions.id, kind: versions.kind, name: versions.name, author: users.name, editedAt: versions.editedAt, elementCount: versions.elementCount,
    }).from(versions).leftJoin(users, eq(users.id, versions.authorId)).where(eq(versions.boardId, boardId)).orderBy(desc(versions.createdAt));
    return { versions: list };
  });

  app.post<Params>('/api/boards/:id/versions', async (request, reply) => {
    const user = await sessions.require(request, reply);
    const { name } = parse(versionSchema, request.body);
    await db.transaction(async (tx) => snapshot(tx, await lockBoard(tx, user.id, parse(idSchema, request.params.id), 'editor'), 'named', user.id, name));
    return reply.code(204).send();
  });

  const load = async (tx: Transaction, boardId: string, id: string): Promise<VersionContent> => {
    const [row] = await tx.select({ content: versions.content }).from(versions).where(and(eq(versions.id, parse(idSchema, id)), eq(versions.boardId, boardId)));
    if (!row) throw notFound('version');
    return JSON.parse((await unzip(row.content)).toString()) as VersionContent;
  };

  app.get<Params>('/api/boards/:id/versions/:version', async (request, reply) => {
    const user = await sessions.require(request, reply);
    const boardId = parse(idSchema, request.params.id);
    return db.transaction(async (tx) => {
      await requireRole(tx, user.id, boardId, 'editor');
      return load(tx, boardId, request.params.version);
    });
  });

  /** An ordinary change like any other: devices receive it on their next sync. */
  app.post<Params>('/api/boards/:id/versions/:version/restore', async (request, reply) => {
    const user = await sessions.require(request, reply);
    await db.transaction(async (tx) => {
      const board = await lockBoard(tx, user.id, parse(idSchema, request.params.id), 'editor');
      const target = await load(tx, board.id, request.params.version);
      const current = await read(tx, board);
      await snapshot(tx, board, 'restore', user.id);
      const wanted = new Set(target.elements.map((el) => el.id));
      const now = new Map(current.elements.map((el) => [el.id, JSON.stringify(el)]));
      const rev = board.rev + 1;
      await writeElements(tx, board.id, rev, target.elements.filter((el) => now.get(el.id) !== JSON.stringify(el)), current.elements.flatMap((el) => (wanted.has(el.id) ? [] : [el.id])));
      await tx.update(boards).set({ rev, name: target.name, background: target.background, updatedAt: nextUpdatedAt(board, Date.now()) }).where(eq(boards.id, board.id));
    });
    return reply.code(204).send();
  });
}
