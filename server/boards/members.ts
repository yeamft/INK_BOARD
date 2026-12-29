import { and, asc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { idSchema, inviteSchema, memberRoleSchema, type Member } from '../../src/services/cloud/contract';
import type { Role } from '../../src/types/document';
import type { Services } from '../app';
import type { Transaction } from '../db/client';
import { boards, members, users } from '../db/schema';
import { ApiError, notFound, parse } from '../errors';
import { requireRole } from './access';

type Params = { Params: { id: string; user: string } };

/** Admins manage editors and viewers. Only the owner appoints or removes admins. */
async function authorize(tx: Transaction, actorId: string, boardId: string, targetId: string, nextRole: Role | null): Promise<void> {
  const { role } = await requireRole(tx, actorId, boardId, 'admin');
  const [target] = await tx.select({ role: members.role }).from(members).where(and(eq(members.boardId, boardId), eq(members.userId, targetId))).for('update');
  if (target?.role === 'owner') throw new ApiError(403, 'The owner’s access cannot be changed.');
  if (role !== 'owner' && (target?.role === 'admin' || nextRole === 'admin')) throw new ApiError(403, 'Only the owner can change who is an admin.');
}

export function memberRoutes(app: FastifyInstance, { db, sessions }: Services): void {
  app.get<Params>('/api/boards/:id/members', async (request, reply) => {
    const user = await sessions.require(request, reply);
    const boardId = parse(idSchema, request.params.id);
    await requireRole(db, user.id, boardId, 'viewer');
    const list: Member[] = await db.select({ userId: users.id, name: users.name, email: users.email, role: members.role })
      .from(members).innerJoin(users, eq(users.id, members.userId)).where(eq(members.boardId, boardId)).orderBy(asc(members.role), asc(users.name));
    return { members: list };
  });

  // Limited, because the answer tells whether an address has an account.
  app.post<Params>('/api/boards/:id/members', { config: { rateLimit: { max: 30, timeWindow: 60_000 } } }, async (request, reply) => {
    const user = await sessions.require(request, reply);
    const boardId = parse(idSchema, request.params.id);
    const { email, role } = parse(inviteSchema, request.body);
    await db.transaction(async (tx) => {
      const { board } = await requireRole(tx, user.id, boardId, 'admin');
      if (board.deletedAt !== null) throw new ApiError(409, 'Restore this board before sharing it.');
      const [person] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email));
      if (!person) throw new ApiError(404, 'Nobody has an account with this email address yet. Ask them to sign up first.');
      await authorize(tx, user.id, boardId, person.id, role);
      await tx.insert(members).values({ boardId, userId: person.id, role, lastOpenedAt: board.updatedAt })
        .onConflictDoUpdate({ target: [members.boardId, members.userId], set: { role } });
    });
    return reply.code(204).send();
  });

  app.patch<Params>('/api/boards/:id/members/:user', async (request, reply) => {
    const user = await sessions.require(request, reply);
    const [boardId, target] = [parse(idSchema, request.params.id), parse(idSchema, request.params.user)];
    const { role } = parse(memberRoleSchema, request.body);
    await db.transaction(async (tx) => {
      await authorize(tx, user.id, boardId, target, role);
      const changed = await tx.update(members).set({ role }).where(and(eq(members.boardId, boardId), eq(members.userId, target))).returning();
      if (changed.length === 0) throw notFound('person');
    });
    return reply.code(204).send();
  });

  /** Removes someone, or lets a person leave a board that was shared with them. */
  app.delete<Params>('/api/boards/:id/members/:user', async (request, reply) => {
    const user = await sessions.require(request, reply);
    const [boardId, target] = [parse(idSchema, request.params.id), request.params.user === 'me' ? user.id : parse(idSchema, request.params.user)];
    await db.transaction(async (tx) => {
      if (target === user.id) {
        const [board] = await tx.select({ ownerId: boards.ownerId }).from(boards).where(eq(boards.id, boardId));
        if (board?.ownerId === user.id) throw new ApiError(403, 'The owner’s access cannot be changed.');
      } else {
        await authorize(tx, user.id, boardId, target, null);
      }
      await tx.delete(members).where(and(eq(members.boardId, boardId), eq(members.userId, target)));
    });
    return reply.code(204).send();
  });
}
