import { and, eq, isNull, or } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { boardStateSchema, createBoardSchema, folderSchema, idSchema, type Workspace } from '../../src/services/cloud/contract';
import type { Services } from '../app';
import { boards, folders, members, users } from '../db/schema';
import { ApiError, parse } from '../errors';
import { requireRole } from './access';
import { deleteBoards } from './assets';

type Params = { Params: { id: string } };

/** Boards and folders as one person sees them. */
export function workspaceRoutes(app: FastifyInstance, { db, blobs, sessions }: Services): void {
  app.get('/api/workspace', async (request, reply): Promise<Workspace> => {
    const user = await sessions.require(request, reply);
    const [rows, list] = await Promise.all([
      db.select({ board: boards, member: members, owner: users.name }).from(members)
        .innerJoin(boards, eq(boards.id, members.boardId)).innerJoin(users, eq(users.id, boards.ownerId))
        .where(and(eq(members.userId, user.id), or(isNull(boards.deletedAt), eq(boards.ownerId, user.id)))),
      db.select({ id: folders.id, name: folders.name }).from(folders).where(eq(folders.userId, user.id)),
    ]);
    return {
      folders: list,
      boards: rows.map(({ board: { id, name, background, createdAt, updatedAt, rev, deletedAt, ownerId }, member: { role, favorite, folderId, lastOpenedAt }, owner }) => ({
        id, name, background, createdAt, updatedAt, rev, deletedAt, role, favorite, folderId, lastOpenedAt, ownerName: ownerId === user.id ? null : owner,
      })),
    };
  });

  app.put<Params>('/api/folders/:id', async (request, reply) => {
    const user = await sessions.require(request, reply);
    const { name } = parse(folderSchema, request.body);
    await db.insert(folders).values({ userId: user.id, id: parse(idSchema, request.params.id), name })
      .onConflictDoUpdate({ target: [folders.userId, folders.id], set: { name } });
    return reply.code(204).send();
  });

  app.delete<Params>('/api/folders/:id', async (request, reply) => {
    const user = await sessions.require(request, reply);
    const id = parse(idSchema, request.params.id);
    await db.transaction(async (tx) => {
      await tx.update(members).set({ folderId: null }).where(and(eq(members.userId, user.id), eq(members.folderId, id)));
      await tx.delete(folders).where(and(eq(folders.userId, user.id), eq(folders.id, id)));
    });
    return reply.code(204).send();
  });

  /** Ids come from the device, so repeating the request after a lost answer creates nothing new. */
  app.post('/api/boards', async (request, reply) => {
    const user = await sessions.require(request, reply);
    const board = parse(createBoardSchema, request.body);
    await db.transaction(async (tx) => {
      const created = await tx.insert(boards).values({ ...board, ownerId: user.id }).onConflictDoNothing().returning({ id: boards.id });
      if (created.length > 0) {
        await tx.insert(members).values({ boardId: board.id, userId: user.id, role: 'owner', lastOpenedAt: board.updatedAt });
        return;
      }
      const [existing] = await tx.select({ ownerId: boards.ownerId }).from(boards).where(eq(boards.id, board.id));
      if (existing?.ownerId !== user.id) throw new ApiError(409, 'This board id is taken.');
    });
    return reply.code(204).send();
  });

  app.patch<Params>('/api/boards/:id', async (request, reply) => {
    const user = await sessions.require(request, reply);
    const { deletedAt, ...state } = parse(boardStateSchema, request.body);
    const boardId = parse(idSchema, request.params.id);
    await requireRole(db, user.id, boardId, deletedAt === undefined ? 'viewer' : 'owner');
    await db.transaction(async (tx) => {
      if (Object.keys(state).length > 0) await tx.update(members).set(state).where(and(eq(members.boardId, boardId), eq(members.userId, user.id)));
      if (deletedAt !== undefined) await tx.update(boards).set({ deletedAt }).where(eq(boards.id, boardId));
    });
    return reply.code(204).send();
  });

  app.delete<Params>('/api/boards/:id', async (request, reply) => {
    const user = await sessions.require(request, reply);
    const { board } = await requireRole(db, user.id, parse(idSchema, request.params.id), 'owner');
    await db.transaction((tx) => deleteBoards(tx, blobs, [board.id]));
    return reply.code(204).send();
  });
}
