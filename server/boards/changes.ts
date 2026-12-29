import { and, eq, gt, isNotNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { idSchema, pushSchema, type Changes } from '../../src/services/cloud/contract';
import type { Services } from '../app';
import type { Transaction } from '../db/client';
import { boards, elements } from '../db/schema';
import { parse } from '../errors';
import { lockBoard, requireRole } from './access';
import { nextUpdatedAt, writeElements } from './elements';
import { snapshotIfDue } from './versions';

const PUSH_LIMIT = 16 * 2 ** 20;
async function readChanges(tx: Transaction, board: typeof boards.$inferSelect, since: number, known: ReadonlySet<string> = new Set()): Promise<Changes> {
  const rows = await tx.select({ id: elements.id, data: elements.data }).from(elements)
    // A device that starts from nothing does not need to hear about deletions.
    .where(and(eq(elements.boardId, board.id), gt(elements.rev, since), since === 0 ? isNotNull(elements.data) : undefined));
  const news = rows.filter((r) => !known.has(r.id));
  return {
    rev: board.rev, name: board.name, background: board.background, updatedAt: board.updatedAt,
    upserts: news.flatMap((r) => r.data ?? []), deletes: news.flatMap((r) => (r.data ? [] : [r.id])),
  };
}

export function changeRoutes(app: FastifyInstance, { db, sessions, config }: Services): void {
  app.get<{ Params: { id: string }; Querystring: { since?: string } }>('/api/boards/:id/changes', async (request, reply) => {
    const user = await sessions.require(request, reply);
    const since = Math.max(0, Math.trunc(Number(request.query.since ?? 0)) || 0);
    // One snapshot, so the revision matches the rows that come with it.
    return db.transaction(async (tx) => readChanges(tx, (await requireRole(tx, user.id, parse(idSchema, request.params.id), 'viewer')).board, since), { isolationLevel: 'repeatable read' });
  });

  /**
   * Stores a device's changes and answers with everyone else's. The last write
   * to each element wins. Repeating a request after a lost answer is harmless.
   */
  app.post<{ Params: { id: string } }>('/api/boards/:id/changes', { bodyLimit: PUSH_LIMIT }, async (request, reply) => {
    const user = await sessions.require(request, reply);
    const push = parse(pushSchema, request.body);
    return db.transaction(async (tx) => {
      const board = await lockBoard(tx, user.id, parse(idSchema, request.params.id), 'editor');
      const { upserts, deletes, name = board.name, background = board.background } = push;
      if (upserts.length + deletes.length > 0) await snapshotIfDue(tx, board, deletes.length, config.versionInterval);
      const rev = board.rev + 1;
      await writeElements(tx, board.id, rev, upserts, deletes);
      const [next] = await tx.update(boards).set({ rev, name, background, updatedAt: nextUpdatedAt(board, push.updatedAt) }).where(eq(boards.id, board.id)).returning();
      return readChanges(tx, next, push.baseRev, new Set([...upserts.map((el) => el.id), ...deletes]));
    });
  });
}
