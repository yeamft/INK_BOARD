import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import type { InkElement } from '../../src/types/document';
import type { Transaction } from '../db/client';
import { elements } from '../db/schema';

const ROWS = 2000;

/** Strictly increasing, and never ahead of the server, whatever the client's clock says. */
export const nextUpdatedAt = (board: { updatedAt: number }, claimed: number): number =>
  Math.max(board.updatedAt + 1, Math.min(claimed, Date.now()));

export async function writeElements(tx: Transaction, boardId: string, rev: number, upserts: readonly InkElement[], deletes: readonly string[]): Promise<void> {
  // A statement may touch each row only once; the last occurrence wins.
  const rows = [...new Map(upserts.map((data) => [data.id, { boardId, id: data.id, rev, data }])).values()];
  for (let i = 0; i < rows.length; i += ROWS) {
    await tx.insert(elements).values(rows.slice(i, i + ROWS)).onConflictDoUpdate({
      target: [elements.boardId, elements.id], set: { rev, data: sql`excluded.data` },
    });
  }
  if (deletes.length > 0) {
    await tx.update(elements).set({ rev, data: null }).where(and(eq(elements.boardId, boardId), inArray(elements.id, [...deletes]), isNotNull(elements.data)));
  }
}
