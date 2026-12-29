import type { BoardSnapshot, InkElement } from '@/types/document';
import type { BoardChanges, BoardRepository, EditorMeta } from './board-repository';

export type SaveStatus = 'saved' | 'saving' | 'error';

export interface AutosaveSource {
  element(id: string): InkElement | undefined;
  readonly boardId: string;
  /** Only the fields the editor owns, so it never overwrites workspace changes. */
  meta(): EditorMeta;
}

const DEBOUNCE = 400;
/** Continuous drawing must not postpone saving forever. */
const MAX_WAIT = 2000;
const RETRY = 4000;
const journalKey = (boardId: string): string => `inkflow:journal:${boardId}`;

/** Collects dirty element ids and writes them in small, atomic batches. */
export class Autosave {
  private dirty = new Set<string>();
  /** Ids handed to the repository but not yet confirmed durable. */
  private inFlight: readonly string[] = [];
  private metaDirty = false;
  /** Whether the pending work is worth showing in the UI (camera moves are not). */
  private visible = false;
  private timer = 0;
  private firstDirtyAt = 0;
  private writing: Promise<void> | null = null;

  constructor(
    private readonly repository: BoardRepository,
    private readonly source: AutosaveSource,
    private readonly onStatus: (status: SaveStatus) => void,
  ) {}

  touch(ids: Iterable<string>): void {
    for (const id of ids) this.dirty.add(id);
    this.schedule(true);
  }

  touchMeta(quiet = false): void {
    this.metaDirty = true;
    this.schedule(!quiet);
  }

  /** Whether an element has a local edit that storage may not hold yet. */
  isPending(id: string): boolean {
    return this.dirty.has(id) || this.inFlight.includes(id);
  }

  /** Forgets unsaved work, because the board is gone. */
  discard(): void {
    window.clearTimeout(this.timer);
    this.dirty.clear();
    this.metaDirty = false;
    localStorage.removeItem(journalKey(this.source.boardId));
  }

  get pending(): boolean {
    return this.dirty.size > 0 || this.metaDirty;
  }

  /** Writes everything outstanding; resolves once it is durable or has failed. */
  async flush(): Promise<void> {
    window.clearTimeout(this.timer);
    this.timer = 0;
    if (this.writing) await this.writing;
    if (!this.pending) return;
    const ids = [...this.dirty];
    const changes = this.collect(ids);
    this.inFlight = ids;
    this.dirty.clear();
    this.metaDirty = false;
    this.firstDirtyAt = 0;
    if (this.visible) this.onStatus('saving');
    this.visible = false;
    this.writing = this.repository.save(changes).then(
      () => {
        if (!this.pending) {
          localStorage.removeItem(journalKey(changes.boardId));
          this.onStatus('saved');
        }
      },
      (error: unknown) => {
        console.error('InkFlow could not save the board', error);
        for (const id of ids) this.dirty.add(id);
        this.metaDirty = true;
        this.visible = true;
        this.onStatus('error');
        this.timer = window.setTimeout(() => void this.flush(), RETRY);
      },
    ).finally(() => {
      this.writing = null;
      this.inFlight = [];
    });
    await this.writing;
  }

  /**
   * Last resort when the page is going away: IndexedDB may not finish, but
   * localStorage is synchronous. The journal is replayed by `recover`.
   */
  journal(): void {
    if (!this.pending && !this.writing) return;
    const changes = this.collect(new Set([...this.inFlight, ...this.dirty]));
    try {
      localStorage.setItem(journalKey(changes.boardId), JSON.stringify(changes));
    } catch {
      // Over quota: the IndexedDB write below is still attempted.
    }
    void this.flush();
  }

  private collect(ids: Iterable<string>): BoardChanges {
    const upserts: InkElement[] = [];
    const deletes: string[] = [];
    for (const id of ids) {
      const el = this.source.element(id);
      if (el) upserts.push(el);
      else deletes.push(id);
    }
    return { boardId: this.source.boardId, meta: this.source.meta(), upserts, deletes };
  }

  private schedule(visible: boolean): void {
    const now = performance.now();
    this.firstDirtyAt ||= now;
    if (visible) {
      this.visible = true;
      this.onStatus('saving');
    }
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.flush(), Math.min(DEBOUNCE, Math.max(0, this.firstDirtyAt + MAX_WAIT - now)));
  }
}

/** Loads a board and replays changes journalled by a page that closed mid-save. */
export async function recover(repository: BoardRepository, boardId: string): Promise<BoardSnapshot | null> {
  const raw = localStorage.getItem(journalKey(boardId));
  if (raw) {
    try {
      const changes: BoardChanges = { ...(JSON.parse(raw) as BoardChanges), boardId };
      const stored = await repository.load(boardId);
      // A newer save (for example from another tab) wins over the journal.
      if (stored && changes.meta.updatedAt >= stored.meta.updatedAt) await repository.save(changes);
    } catch (error) {
      console.error('InkFlow could not replay the recovery journal', error);
    }
    localStorage.removeItem(journalKey(boardId));
  }
  return repository.load(boardId);
}
