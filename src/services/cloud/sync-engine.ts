import { Emitter } from '@/utils/emitter';
import type { IdbRepository, SyncRecord } from '../idb-repository';
import { CloudError, OfflineError, type CloudApi } from './api';
import { SyncStore, type Merged } from './sync-store';

export type SyncState = 'idle' | 'syncing' | 'offline' | 'signed-out' | 'error';
export interface SyncStatus { readonly state: SyncState; readonly pending: boolean; readonly message: string | null }

export interface SyncEvents {
  status: SyncStatus;
  /** Board content arrived from the server. */
  merged: Merged;
  /** The board list or folders changed. */
  workspace: void;
  /** Unsent work was kept as a new board, because its board is gone. */
  rescued: string;
}

/** Characters of JSON per upload; large boards go up in several steps. */
const PUSH_SIZE = 2_000_000;

/** Lets one tab at a time talk to the server for this account. */
export type Exclusive = <T>(work: () => Promise<T>) => Promise<T>;

/**
 * Keeps this device and the server the same. The editor only ever writes to the
 * local database; this uploads what is new there and merges what others wrote.
 * A run can stop anywhere and simply be repeated.
 */
export class SyncEngine {
  readonly events = new Emitter<SyncEvents>();
  readonly store: SyncStore;
  status: SyncStatus = { state: 'idle', pending: false, message: null };
  private running: Promise<void> | null = null;
  private again = false;
  private stopped = false;

  constructor(private readonly repository: IdbRepository, private readonly api: CloudApi, private readonly exclusive: Exclusive = (work) => work()) {
    this.store = new SyncStore(repository);
  }

  /** Syncs everything. Calls during a run cause exactly one more, so the caller's changes are included. */
  run(): Promise<void> {
    if (this.stopped) return Promise.resolve();
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      do {
        this.again = false;
        await this.exclusive(() => this.cycle());
      } while (this.again && !this.stopped && this.status.state === 'idle');
    })().finally(() => { this.running = null; });
    return this.running;
  }

  /** No further runs; resolves when the current one is over. */
  async stop(): Promise<void> {
    this.stopped = true;
    await this.running;
  }

  private setStatus(state: SyncState, pending: boolean, message: string | null = null): void {
    this.status = { state, pending, message };
    this.events.emit('status', this.status);
  }

  private async cycle(): Promise<void> {
    this.setStatus('syncing', await this.store.pending());
    // One board that fails must not keep the others from syncing.
    const problems: unknown[] = [];
    try {
      await this.sendTasks();
      for (const record of await this.store.records()) await this.guard(problems, () => this.sendBoard(record));
      const workspace = await this.api.workspace();
      const { changed, lost } = await this.store.applyWorkspace(workspace);
      for (const id of lost) await this.drop(id);
      if (changed.length + lost.length > 0) this.events.emit('workspace', undefined);
      const local = new Map((await this.store.records()).map((r) => [r.boardId, r]));
      for (const { id, rev } of workspace.boards) {
        const known = local.get(id)?.rev;
        if (known !== null && known !== undefined && rev > known) await this.guard(problems, async () => this.receive(await this.store.merge(id, await this.api.pull(id, known), null, null)));
      }
      if (problems.length > 0) throw problems[0];
      this.setStatus('idle', await this.store.pending());
    } catch (error) {
      const pending = await this.store.pending().catch(() => true);
      if (error instanceof OfflineError) this.setStatus('offline', pending);
      else if (error instanceof CloudError && error.status === 401) this.setStatus('signed-out', pending);
      else {
        console.error('InkFlow could not sync', error);
        this.setStatus('error', pending, error instanceof CloudError ? error.message : null);
      }
    }
  }

  private async guard(problems: unknown[], work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      if (error instanceof OfflineError || (error instanceof CloudError && error.status === 401)) throw error;
      problems.push(error);
    }
  }

  private async sendTasks(): Promise<void> {
    for (const task of await this.store.tasks()) {
      try {
        if (task.kind === 'folder') {
          const name = await this.store.folderName(task.id);
          if (name !== null) await this.api.putFolder(task.id, name);
        } else if (task.kind === 'folder-delete') await this.api.deleteFolder(task.id);
        else if (task.kind === 'board-delete') await this.api.deleteBoard(task.id);
        else await this.api.leaveBoard(task.id);
      } catch (error) {
        // Already gone is what we wanted.
        if (!(error instanceof CloudError && error.status === 404)) throw error;
      }
      await this.store.finishTask(task);
    }
  }

  private async sendBoard(record: SyncRecord): Promise<void> {
    const { boardId, stamp } = record;
    if (record.rev !== null && !record.meta && !record.state && !(await this.store.hasOutbox(boardId))) return;
    const board = await this.repository.getBoard(boardId);
    if (!board) return;
    try {
      if (record.rev === null) {
        const { id, name, background, createdAt, updatedAt } = board;
        await this.api.createBoard({ id, name, background, createdAt, updatedAt });
        await this.store.update(boardId, (r) => ({ ...r, rev: 0, meta: r.meta && r.stamp !== stamp }));
      }
      if (record.state) {
        const { favorite, folderId, lastOpenedAt, deletedAt } = board;
        await this.api.updateBoard(boardId, { favorite, folderId, lastOpenedAt, ...(board.role === 'owner' ? { deletedAt } : {}) });
        await this.store.update(boardId, (r) => ({ ...r, state: r.state && r.stamp !== stamp }));
      }
      await this.sendContent(boardId);
    } catch (error) {
      // Access was withdrawn while there was unsent work.
      if (error instanceof CloudError && (error.status === 404 || error.status === 403)) return this.drop(boardId);
      throw error;
    }
  }

  private async sendContent(boardId: string): Promise<void> {
    for (;;) {
      const [record, board, out] = await Promise.all([
        this.store.records().then((all) => all.find((r) => r.boardId === boardId)), this.repository.getBoard(boardId), this.store.outgoing(boardId, PUSH_SIZE),
      ]);
      if (!record || !board || (out.stamps.size === 0 && !record.meta)) return;
      await this.sendPictures(record, out.upserts.flatMap((el) => (el.type === 'image' ? [el.assetId] : [])));
      const changes = await this.api.push(boardId, {
        baseRev: record.rev ?? 0, updatedAt: board.updatedAt, ...(record.meta ? { name: board.name, background: board.background } : {}),
        upserts: out.upserts, deletes: [...out.deletes],
      });
      this.receive(await this.store.merge(boardId, changes, out, record.stamp));
    }
  }

  private async sendPictures(record: SyncRecord, ids: readonly string[]): Promise<void> {
    const done = new Set(record.uploaded);
    for (const id of new Set(ids)) {
      if (done.has(id)) continue;
      const blob = await this.repository.getAsset(id);
      // Missing here means it came from the server, or was never available.
      if (blob) await this.api.putAsset(record.boardId, id, blob);
      done.add(id);
    }
    if (done.size > record.uploaded.length) await this.store.update(record.boardId, (r) => ({ ...r, uploaded: [...done] }));
  }

  private receive(merged: Merged): void {
    this.events.emit('merged', merged);
  }

  private async drop(boardId: string): Promise<void> {
    const rescued = await this.store.drop(boardId);
    if (rescued) {
      this.again = true;
      this.events.emit('rescued', rescued);
    }
    this.events.emit('workspace', undefined);
  }
}
