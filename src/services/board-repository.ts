import type { BoardMeta, BoardSnapshot, Folder, InkElement } from '@/types/document';

/** The part of a board's metadata that the editor writes. */
export type EditorMeta = Pick<BoardMeta, 'name' | 'schemaVersion' | 'updatedAt' | 'background' | 'camera'>;

export interface BoardChanges {
  readonly boardId: string;
  readonly meta: EditorMeta;
  readonly upserts: readonly InkElement[];
  readonly deletes: readonly string[];
}

/**
 * Storage boundary for the editor. It always writes to this device; for signed-in
 * people `SyncEngine` copies the changes to the server afterwards.
 */
export interface BoardRepository {
  load(boardId: string): Promise<BoardSnapshot | null>;
  /** Applies all changes atomically. Rejects if the board no longer exists. */
  save(changes: BoardChanges): Promise<void>;
}

export interface AssetRepository {
  /** Stores a picture and returns its content-derived id. */
  putAsset(blob: Blob): Promise<string>;
  getAsset(id: string): Promise<Blob | null>;
}

/** Pictures as one board sees them. The board matters when a picture has to be downloaded first. */
export interface BoardAssets {
  putAsset(blob: Blob): Promise<string>;
  getAsset(id: string, boardId: string): Promise<Blob | null>;
}

export const assetsOf = (repository: BoardAssets, boardId: string): AssetRepository => ({
  putAsset: (blob) => repository.putAsset(blob),
  getAsset: (id) => repository.getAsset(id, boardId),
});

/** `updatedAt` is the board's when these were drawn; a mismatch means they are outdated. */
export interface Thumbnails { readonly light: Blob; readonly dark: Blob; readonly updatedAt: number }

/** Storage boundary for the dashboard. */
export interface WorkspaceRepository {
  listBoards(): Promise<BoardMeta[]>;
  createBoard(input: { name: string; background?: BoardMeta['background']; folderId?: string | null; elements?: readonly InkElement[] }): Promise<BoardMeta>;
  updateBoard(id: string, patch: Partial<Pick<BoardMeta, 'name' | 'favorite' | 'folderId' | 'deletedAt' | 'lastOpenedAt'>>): Promise<void>;
  duplicateBoard(id: string): Promise<BoardMeta>;
  /** Permanently deletes boards and the pictures only they used. */
  purgeBoards(ids: readonly string[]): Promise<void>;
  listFolders(): Promise<Folder[]>;
  putFolder(folder: Folder): Promise<void>;
  /** Boards inside the folder are kept and become unfiled. */
  deleteFolder(id: string): Promise<void>;
  getThumbnails(boardId: string): Promise<Thumbnails | null>;
  putThumbnails(boardId: string, thumbnails: Thumbnails): Promise<void>;
}
