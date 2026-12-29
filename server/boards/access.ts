import { and, eq } from 'drizzle-orm';
import { allows, type Role } from '../../src/types/document';
import type { Database, Transaction } from '../db/client';
import { boards, members } from '../db/schema';
import { ApiError, notFound } from '../errors';

/**
 * The one authorization check for boards. People without access get the same
 * answer as for a board that does not exist. Boards in the trash are visible to
 * their owner only.
 */
export async function requireRole(db: Database | Transaction, userId: string, boardId: string, needed: Role) {
  const [row] = await db.select({ role: members.role, board: boards }).from(members).innerJoin(boards, eq(boards.id, members.boardId))
    .where(and(eq(members.boardId, boardId), eq(members.userId, userId)));
  if (!row || (row.board.deletedAt !== null && row.role !== 'owner')) throw notFound();
  if (!allows(row.role, needed)) throw new ApiError(403, 'You do not have permission to do this.');
  return row;
}

/** Same check, holding the board so concurrent changes get distinct revisions. */
export async function lockBoard(tx: Transaction, userId: string, boardId: string, needed: Role) {
  await tx.select({ id: boards.id }).from(boards).where(eq(boards.id, boardId)).for('update');
  return (await requireRole(tx, userId, boardId, needed)).board;
}
