import type { InkElement } from '@/types/document';
import { SCHEMA_VERSION } from '@/types/document';
import { createId } from '@/utils/id';
import type { IdbRepository, SyncRecord, SyncTask } from '../idb-repository';
import type { BoardSummary, Changes, Workspace } from './contract';

export interface Outgoing {
  readonly upserts: readonly InkElement[];
  readonly deletes: readonly string[];
  /** Element id to the stamp it had when read. */
  readonly stamps: ReadonlyMap<string, string>;
}

/** What changed on this device because of the server. */
export interface Merged { readonly boardId: string; readonly ids: readonly string[] }

/** The sync engine's view of the local database. Every merge is one transaction. */
export class SyncStore {
  constructor(private readonly repository: IdbRepository) {}

  async records(): Promise<SyncRecord[]> {
    return (await this.repository.open()).getAll('sync');
  }

  async tasks(): Promise<SyncTask[]> {
    return (await this.repository.open()).getAll('tasks');
  }

  async finishTask({ kind, id }: SyncTask): Promise<void> {
    await (await this.repository.open()).delete('tasks', [kind, id]);
  }

  async folderName(id: string): Promise<string | null> {
    return (await (await this.repository.open()).get('folders', id))?.name ?? null;
  }

  /** Whether anything still has to be uploaded. */
  async pending(): Promise<boolean> {
    const db = await this.repository.open();
    const [outbox, tasks, records] = await Promise.all([db.count('outbox'), db.count('tasks'), db.getAll('sync')]);
    return outbox + tasks > 0 || records.some((r) => r.rev === null || r.meta || r.state);
  }

  async hasOutbox(boardId: string): Promise<boolean> {
    return (await (await this.repository.open()).countFromIndex('outbox', 'board', boardId)) > 0;
  }

  /** Unsent element changes, up to about `limit` characters of JSON. */
  async outgoing(boardId: string, limit: number): Promise<Outgoing> {
    const tx = (await this.repository.open()).transaction(['outbox', 'elements']);
    const upserts: InkElement[] = [];
    const deletes: string[] = [];
    const stamps = new Map<string, string>();
    let size = 0;
    for await (const { value } of tx.objectStore('outbox').index('board').iterate(boardId)) {
      const element = (await tx.objectStore('elements').get([boardId, value.id]))?.element;
      if (element) upserts.push(element);
      else deletes.push(value.id);
      stamps.set(value.id, value.stamp);
      size += element ? JSON.stringify(element).length : 20;
      if (size > limit || stamps.size >= 5000) break;
    }
    return { upserts, deletes, stamps };
  }

  /** Marks `sent` as done unless it was edited again meanwhile, and merges what came back. */
  async merge(boardId: string, changes: Changes, sent: Outgoing | null, sentStamp: string | null): Promise<Merged> {
    const tx = (await this.repository.open()).transaction(['boards', 'elements', 'outbox', 'sync'], 'readwrite');
    const [boards, elements, outbox] = [tx.objectStore('boards'), tx.objectStore('elements'), tx.objectStore('outbox')];
    const [board, sync] = await Promise.all([boards.get(boardId), tx.objectStore('sync').get(boardId)]);
    if (!board || !sync) {
      await tx.done;
      return { boardId, ids: [] };
    }
    for (const [id, stamp] of sent?.stamps ?? []) if ((await outbox.get([boardId, id]))?.stamp === stamp) void outbox.delete([boardId, id]);
    const unsent = new Set((await outbox.index('board').getAll(boardId)).map((row) => row.id));
    const ids: string[] = [];
    for (const element of changes.upserts) {
      // A newer local edit wins; it is on its way to the server.
      if (unsent.has(element.id)) continue;
      void elements.put({ boardId, id: element.id, element });
      ids.push(element.id);
    }
    for (const id of changes.deletes) {
      if (unsent.has(id)) continue;
      void elements.delete([boardId, id]);
      ids.push(id);
    }
    const meta = sync.meta && !(sentStamp !== null && sync.stamp === sentStamp);
    const { name, background, updatedAt } = changes;
    void boards.put({ ...board, ...(meta ? {} : { name, background }), updatedAt: Math.max(updatedAt, unsent.size > 0 || meta ? board.updatedAt : 0) });
    void tx.objectStore('sync').put({ ...sync, rev: changes.rev, meta });
    await tx.done;
    return { boardId, ids };
  }

  async update(boardId: string, change: (record: SyncRecord) => SyncRecord): Promise<void> {
    const { store, done } = (await this.repository.open()).transaction('sync', 'readwrite');
    const record = await store.get(boardId);
    if (record) void store.put(change(record));
    await done;
  }

  /**
   * Adopts the server's list. Content is pulled separately, by comparing
   * revisions. Returns the local boards that no longer exist there.
   */
  async applyWorkspace({ boards: incoming, folders }: Workspace): Promise<{ changed: string[]; lost: string[] }> {
    const tx = (await this.repository.open()).transaction(['boards', 'folders', 'sync', 'tasks'], 'readwrite');
    const [boards, sync] = [tx.objectStore('boards'), tx.objectStore('sync')];
    const tasks = new Set((await tx.objectStore('tasks').getAll()).map((t) => `${t.kind}:${t.id}`));
    const changed: string[] = [];
    for (const remote of incoming) {
      if (tasks.has(`board-delete:${remote.id}`) || tasks.has(`leave:${remote.id}`)) continue;
      const [local, record] = await Promise.all([boards.get(remote.id), sync.get(remote.id)]);
      const { favorite, folderId, lastOpenedAt, deletedAt, role, ownerName } = remote;
      if (!local) {
        void boards.put({ ...this.newMeta(remote), role, ownerName });
        void sync.put({ boardId: remote.id, rev: 0, meta: false, state: false, stamp: createId(), uploaded: [] });
        changed.push(remote.id);
      } else {
        const next = { ...local, role, ownerName, ...(record?.state ? {} : { favorite, folderId, lastOpenedAt, deletedAt }) };
        if (JSON.stringify(next) !== JSON.stringify(local)) {
          void boards.put(next);
          changed.push(remote.id);
        }
      }
    }
    const known = new Set(incoming.map((b) => b.id));
    const lost = (await sync.getAll()).filter((r) => r.rev !== null && !known.has(r.boardId)).map((r) => r.boardId);

    const folderStore = tx.objectStore('folders');
    const names = new Map(folders.map((f) => [f.id, f.name]));
    for (const local of await folderStore.getAll()) {
      if (!names.has(local.id) && !tasks.has(`folder:${local.id}`)) void folderStore.delete(local.id);
    }
    for (const [id, name] of names) if (!tasks.has(`folder-delete:${id}`) && !tasks.has(`folder:${id}`)) void folderStore.put({ id, name });
    await tx.done;
    return { changed, lost };
  }

  private newMeta({ id, name, background, createdAt, updatedAt, favorite, folderId, lastOpenedAt, deletedAt }: BoardSummary) {
    return { id, name, background, createdAt, updatedAt, favorite, folderId, lastOpenedAt, deletedAt, schemaVersion: SCHEMA_VERSION, camera: null };
  }

  /** The board is gone from the server, or no longer ours. Unsent work is kept as a separate board. */
  async drop(boardId: string): Promise<string | null> {
    let rescued: string | null = null;
    const board = await this.repository.load(boardId);
    if (board && await this.hasOutbox(boardId)) {
      const now = Date.now();
      rescued = `${board.meta.name} (recovered)`;
      await this.repository.insert({ ...board.meta, id: createId(), name: rescued, createdAt: now, updatedAt: now, role: 'owner', ownerName: null, folderId: null, favorite: false, deletedAt: null }, board.elements);
    }
    await this.repository.purgeBoards([boardId], false);
    return rescued;
  }
}
