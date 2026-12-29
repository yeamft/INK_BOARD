import type { FrameElement, InkElement } from '@/types/document';
import { Emitter } from '@/utils/emitter';
import type { Bounds } from './geometry/bounds';
import { paintBounds } from './geometry/element-geometry';
import { HierarchicalGrid } from './spatial-index/hierarchical-grid';
import { carryTextLayout } from './text/layout';

export interface ElementChange {
  readonly id: string;
  readonly before: InkElement | null;
  readonly after: InkElement | null;
}

export const byPaintOrder = (a: InkElement, b: InkElement): number => a.z - b.z || (a.id < b.id ? -1 : 1);

/**
 * The single source of truth for board content. Every mutation goes through
 * `apply`, which is also where a future sync layer would feed remote edits.
 */
export class Scene {
  readonly events = new Emitter<{ change: readonly ElementChange[] }>();
  private readonly elements = new Map<string, InkElement>();
  private readonly index = new HierarchicalGrid();
  private readonly frameIds = new Set<string>();
  private ordered: InkElement[] | null = [];
  private shown: readonly InkElement[] | null = null;
  /** Increases with every change; lets views detect stale snapshots. */
  version = 0;

  get size(): number {
    return this.elements.size;
  }

  get(id: string): InkElement | undefined {
    return this.elements.get(id);
  }

  has(id: string): boolean {
    return this.elements.has(id);
  }

  /** All elements, back to front. */
  all(): readonly InkElement[] {
    return (this.ordered ??= [...this.elements.values()].sort(byPaintOrder));
  }

  /** Everything that is not hidden, back to front. */
  visible(): readonly InkElement[] {
    return (this.shown ??= this.all().some((el) => el.hidden) ? this.all().filter((el) => !el.hidden) : this.all());
  }

  /** Visible frames, back to front. Kept separately because titles are looked up on every pointer move. */
  frames(): readonly FrameElement[] {
    return Array.from(this.frameIds, (id) => this.elements.get(id) as FrameElement).filter((f) => !f.hidden).sort(byPaintOrder);
  }

  /** Elements whose paint may touch `area`, back to front. */
  query(area: Bounds, includeHidden = false): readonly InkElement[] {
    const ids = this.index.query(area);
    const pool = includeHidden ? this.all() : this.visible();
    if (ids.size === this.elements.size) return pool;
    if (ids.size > this.elements.size / 4) return pool.filter((el) => ids.has(el.id));
    return Array.from(ids, (id) => this.elements.get(id)!).filter((el) => includeHidden || !el.hidden).sort(byPaintOrder);
  }

  topZ(): number {
    return this.all().at(-1)?.z ?? 0;
  }

  apply(updates: Iterable<readonly [string, InkElement | null]>): void {
    const changes: ElementChange[] = [];
    for (const [id, after] of updates) {
      const before = this.elements.get(id) ?? null;
      if (before === after) continue;
      if (after) {
        this.elements.set(id, after);
        this.index.set(id, paintBounds(after));
        if (after.type === 'frame') this.frameIds.add(id);
        if (before) carryTextLayout(before, after);
      } else {
        this.elements.delete(id);
        this.index.delete(id);
        this.frameIds.delete(id);
      }
      changes.push({ id, before, after });
    }
    if (changes.length === 0) return;
    this.ordered = null;
    this.shown = null;
    this.version++;
    this.events.emit('change', changes);
  }
}
