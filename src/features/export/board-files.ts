import { BoardFileError } from '@/engine/serialization/schema';
import type { EditorSession } from '@/features/editor/session';
import { pickFiles } from '@/features/import/import-files';
import { readBoardFile } from '@/services/board-file';
import { toast } from '@/stores/toast-store';

/** Replaces the board's content with a file. Undo brings the old content back. */
export function openBoardFile(session: EditorSession): void {
  pickFiles('.inkflow,.json,application/json', async ([file]) => {
    try {
      const board = await readBoardFile(session.assets, file);
      session.engine.replaceAll(board.elements, 'Open file');
      session.rename(board.name);
      session.setBackground(board.background);
      session.engine.zoomToFit();
      toast(`Opened “${board.name}”. Undo restores your previous content.`);
    } catch (error) {
      toast(error instanceof BoardFileError ? error.message : 'This file could not be read.', { tone: 'danger' });
    }
  }, false);
}
