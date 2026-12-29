import { deleteDB, openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { upgradeElement } from '@/engine/commands/new-element';
import { allows, SCHEMA_VERSION, type BoardMeta, type BoardSnapshot, type Folder, type InkElement } from '@/types/document';
import { createId } from '@/utils/id';
import type { BoardAssets, BoardChanges, BoardRepository, Thumbnails, WorkspaceRepository } from './board-repository';

interface ElementRow { boardId: string; id: string; element: InkElement }

/** What the server still has to hear about one board. */
export interface SyncRecord {
  readonly boardId: string;
  /** Last server revision merged here; `null` until the board exists there. */
  readonly rev: number | null;
  /** Name or background changed. */
  readonly meta: boolean;
  /** Favorite, folder, trash or last-opened changed. */
  readonly state: boolean;
  /** Changes on every local edit, so a finished upload knows whether it is still current. */
  readonly stamp: string;
  /** Pictures already uploaded to this board. */
  readonly uploaded: readonly string[];
}
interface OutboxRow { boardId: string; id: string; stamp: string }
/** Workspace changes that are not about a board's content. */
export interface SyncTask { readonly kind: 'folder' | 'folder-delete' | 'board-delete' | 'leave'; readonly id: string }

export interface InkFlowDB extends DBSchema {
  sync: { key: string; value: SyncRecord };
  outbox: { key: [string, string]; value: OutboxRow; indexes: { board: string } };
  tasks: { key: [string, string]; value: SyncTask };
  boards: { key: string; value: BoardMeta };
  elements: { key: [string, string]; value: ElementRow; indexes: { board: string } };
  folders: { key: string; value: Folder };
  assets: { key: string; value: { id: string; blob: Blob } };
  thumbnails: { key: string; value: { boardId: string } & Thumbnails };
}

/** Hex SHA-256 prefix; identical pictures are stored once. */
async function assetIdOf(blob: Blob): Promise<string> {
  // crypto.subtle only exists in secure contexts.
  if (!globalThis.crypto?.subtle) return createId();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
  return Array.from(digest.subarray(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
}

export interface CloudHooks {
  /** Something changed here that the server should hear about. */
  changed(): void;
  /** Fetches a picture this device does not have. Rejects when offline. */
  download(boardId: string, assetId: string): Promise<Blob | null>;
}

export interface RepositoryOptions {
  /** An older tab prevents the storage upgrade. */
  onBlocked?(): void;
  /** Elements were saved; lets other tabs follow along. */
  onSaved?(boardId: string, ids: readonly string[]): void;
  /** Set for accounts: records what the server has to hear about. */
  readonly cloud?: CloudHooks;
}

const freshSync = (boardId: string): SyncRecord => ({ boardId, rev: null, meta: true, state: true, stamp: createId(), uploaded: [] });

/** Stores one record per element, so saving a stroke never rewrites the board. */
export class IdbRepository implements BoardRepository, WorkspaceRepository, BoardAssets {
  private db: Promise<IDBPDatabase<InkFlowDB>> | null = null;

  constructor(readonly name = 'inkflow', private readonly options: RepositoryOptions = {}) {}

  private get cloud(): CloudHooks | undefined {
    return this.options.cloud;
  }

  /** Public for the sync store, which shares this database's transactions. */
  open(): Promise<IDBPDatabase<InkFlowDB>> {
    this.db ??= openDB<InkFlowDB>(this.name, 3, {
      async upgrade(db, from, _to, tx) {
        if (from < 1) {
          db.createObjectStore('boards', { keyPath: 'id' });
          db.createObjectStore('elements', { keyPath: ['boardId', 'id'] }).createIndex('board', 'boardId');
        }
        if (from < 2) {
          db.createObjectStore('folders', { keyPath: 'id' });
          db.createObjectStore('assets', { keyPath: 'id' });
          db.createObjectStore('thumbnails', { keyPath: 'boardId' });
          const boards = tx.objectStore('boards');
          for (const board of await boards.getAll()) {
            await boards.put({ ...board, lastOpenedAt: board.updatedAt, favorite: false, folderId: null, deletedAt: null });
          }
        }
        if (from < 3) {
          db.createObjectStore('sync', { keyPath: 'boardId' });
          db.createObjectStore('outbox', { keyPath: ['boardId', 'id'] }).createIndex('board', 'boardId');
          db.createObjectStore('tasks', { keyPath: ['kind', 'id'] });
          const boards = tx.objectStore('boards');
          for (const board of await boards.getAll()) await boards.put({ ...board, role: 'owner', ownerName: null });
        }
      },
      blocked: () => this.options.onBlocked?.(),
      // Let a newer version of the app in another tab upgrade the database.
      blocking: () => {
        void this.db?.then((db) => db.close());
        this.db = null;
      },
    }).catch((error: unknown) => {
      this.db = null; // Allow a later retry.
      throw error;
    });
    return this.db;
  }

  async load(boardId: string): Promise<BoardSnapshot | null> {
    const tx = (await this.open()).transaction(['boards', 'elements']);
    const [meta, rows] = await Promise.all([
      tx.objectStore('boards').get(boardId),
      tx.objectStore('elements').index('board').getAll(boardId),
    ]);
    // Rows written by older versions are upgraded as they are read.
    return meta ? { meta, elements: rows.map((row) => upgradeElement(row.element)) } : null;
  }

  /** Current versions of some elements; ids that no longer exist are left out. */
  async readElements(boardId: string, ids: readonly string[]): Promise<InkElement[]> {
    const { store } = (await this.open()).transaction('elements');
    const rows = await Promise.all(ids.map((id) => store.get([boardId, id])));
    return rows.flatMap((row) => (row ? [upgradeElement(row.element)] : []));
  }

  async getBoard(boardId: string): Promise<BoardMeta | null> {
    return (await (await this.open()).get('boards', boardId)) ?? null;
  }

  async save({ boardId, meta, upserts, deletes }: BoardChanges): Promise<void> {
    const tx = (await this.open()).transaction(['boards', 'elements', 'sync', 'outbox'], 'readwrite');
    const boards = tx.objectStore('boards');
    const current = await boards.get(boardId);
    if (!current) throw new Error('This board was deleted.');
    if (!allows(current.role, 'editor')) {
      // Looking around is fine; nothing else may change.
      void boards.put({ ...current, camera: meta.camera });
      return tx.done;
    }
    const elements = tx.objectStore('elements');
    const { name, schemaVersion, updatedAt, background, camera } = meta;
    void boards.put({ ...current, name, schemaVersion, updatedAt: Math.max(updatedAt, current.updatedAt), background, camera });
    for (const element of upserts) void elements.put({ boardId, id: element.id, element });
    for (const id of deletes) void elements.delete([boardId, id]);
    const metaChanged = name !== current.name || background !== current.background;
    const edited = metaChanged || upserts.length + deletes.length > 0;
    if (this.cloud && edited) {
      const stamp = createId();
      for (const id of [...upserts.map((el) => el.id), ...deletes]) void tx.objectStore('outbox').put({ boardId, id, stamp });
      const sync = await tx.objectStore('sync').get(boardId) ?? freshSync(boardId);
      void tx.objectStore('sync').put({ ...sync, meta: sync.meta || metaChanged, stamp });
    }
    await tx.done;
    if (edited) {
      this.options.onSaved?.(boardId, [...upserts.map((el) => el.id), ...deletes]);
      this.cloud?.changed();
    }
  }

  async listBoards(): Promise<BoardMeta[]> {
    return (await this.open()).getAll('boards');
  }

  async createBoard({ name, background = 'dots', folderId = null, elements = [] }: Parameters<WorkspaceRepository['createBoard']>[0]): Promise<BoardMeta> {
    const now = Date.now();
    const meta: BoardMeta = {
      id: createId(), name, background, folderId, schemaVersion: SCHEMA_VERSION, createdAt: now, updatedAt: now, lastOpenedAt: now,
      camera: null, favorite: false, deletedAt: null, role: 'owner', ownerName: null,
    };
    await this.insert(meta, elements);
    return meta;
  }

  async updateBoard(id: string, patch: Partial<BoardMeta>): Promise<void> {
    const tx = (await this.open()).transaction(['boards', 'sync'], 'readwrite');
    const board = await tx.objectStore('boards').get(id);
    if (!board) return tx.done;
    const renamed = patch.name !== undefined && patch.name !== board.name;
    void tx.objectStore('boards').put({ ...board, ...patch, updatedAt: renamed ? Math.max(Date.now(), board.updatedAt + 1) : board.updatedAt });
    if (this.cloud) {
      const sync = await tx.objectStore('sync').get(id) ?? freshSync(id);
      const state = Object.keys(patch).some((key) => key !== 'name');
      void tx.objectStore('sync').put({ ...sync, meta: sync.meta || renamed, state: sync.state || state, stamp: createId() });
    }
    await tx.done;
    this.cloud?.changed();
  }

  async duplicateBoard(id: string): Promise<BoardMeta> {
    const source = await this.load(id);
    if (!source) throw new Error('This board no longer exists.');
    // The copy is a separate board, so it needs the pictures themselves.
    for (const el of source.elements) if (el.type === 'image') await this.getAsset(el.assetId, id);
    const now = Date.now();
    const meta: BoardMeta = {
      ...source.meta, id: createId(), name: `${source.meta.name} copy`, createdAt: now, updatedAt: now, lastOpenedAt: now, favorite: false, role: 'owner', ownerName: null,
      folderId: source.meta.role === 'owner' ? source.meta.folderId : null,
    };
    await this.insert(meta, source.elements);
    return meta;
  }

  /** Adds a complete board as new. */
  async insert(meta: BoardMeta, elements: readonly InkElement[]): Promise<void> {
    const tx = (await this.open()).transaction(['boards', 'elements', 'sync', 'outbox'], 'readwrite');
    void tx.objectStore('boards').put(meta);
    for (const element of elements) void tx.objectStore('elements').put({ boardId: meta.id, id: element.id, element });
    if (this.cloud) {
      const sync = freshSync(meta.id);
      void tx.objectStore('sync').put(sync);
      for (const { id } of elements) void tx.objectStore('outbox').put({ boardId: meta.id, id, stamp: sync.stamp });
    }
    await tx.done;
    this.cloud?.changed();
  }

  /** Deletes boards; boards of other people are left instead. */
  async purgeBoards(ids: readonly string[], tellServer = true): Promise<void> {
    const gone = new Set(ids);
    const tx = (await this.open()).transaction(['boards', 'elements', 'assets', 'thumbnails', 'sync', 'outbox', 'tasks'], 'readwrite');
    const candidates = new Set<string>();
    const kept = new Set<string>();
    for await (const cursor of tx.objectStore('elements')) {
      const { boardId, element } = cursor.value;
      if (element.type === 'image') (gone.has(boardId) ? candidates : kept).add(element.assetId);
      if (gone.has(boardId)) void cursor.delete();
    }
    for (const asset of candidates) if (!kept.has(asset)) void tx.objectStore('assets').delete(asset);
    for (const id of ids) {
      const [board, sync] = await Promise.all([tx.objectStore('boards').get(id), tx.objectStore('sync').get(id)]);
      if (this.cloud && tellServer && board && sync && sync.rev !== null) {
        void tx.objectStore('tasks').put({ kind: board.role === 'owner' ? 'board-delete' : 'leave', id });
      }
      for (const key of await tx.objectStore('outbox').index('board').getAllKeys(id)) void tx.objectStore('outbox').delete(key);
      for (const store of ['boards', 'thumbnails', 'sync'] as const) void tx.objectStore(store).delete(id);
    }
    await tx.done;
    if (tellServer) this.cloud?.changed();
  }

  async listFolders(): Promise<Folder[]> {
    return (await (await this.open()).getAll('folders')).sort((a, b) => a.name.localeCompare(b.name));
  }

  async putFolder(folder: Folder): Promise<void> {
    const tx = (await this.open()).transaction(['folders', 'tasks'], 'readwrite');
    void tx.objectStore('folders').put(folder);
    if (this.cloud) void tx.objectStore('tasks').put({ kind: 'folder', id: folder.id });
    await tx.done;
    this.cloud?.changed();
  }

  async deleteFolder(id: string): Promise<void> {
    const tx = (await this.open()).transaction(['folders', 'boards', 'tasks'], 'readwrite');
    void tx.objectStore('folders').delete(id);
    const boards = tx.objectStore('boards');
    for (const board of await boards.getAll()) if (board.folderId === id) void boards.put({ ...board, folderId: null });
    if (this.cloud) {
      void tx.objectStore('tasks').delete(['folder', id]);
      void tx.objectStore('tasks').put({ kind: 'folder-delete', id });
    }
    await tx.done;
    this.cloud?.changed();
  }

  async getThumbnails(boardId: string): Promise<Thumbnails | null> {
    return (await (await this.open()).get('thumbnails', boardId)) ?? null;
  }

  /** Removes this whole database from the device. */
  async destroy(): Promise<void> {
    (await this.open()).close();
    this.db = null;
    await deleteDB(this.name);
  }

  async putThumbnails(boardId: string, thumbnails: Thumbnails): Promise<void> {
    await (await this.open()).put('thumbnails', { ...thumbnails, boardId });
  }

  async putAsset(blob: Blob): Promise<string> {
    const id = await assetIdOf(blob);
    await (await this.open()).put('assets', { id, blob });
    return id;
  }

  async getAsset(id: string, boardId?: string): Promise<Blob | null> {
    const local = (await (await this.open()).get('assets', id))?.blob;
    if (local || !this.cloud || !boardId) return local ?? null;
    const blob = await this.cloud.download(boardId, id);
    if (blob) await (await this.open()).put('assets', { id, blob });
    return blob;
  }
}
