import type { Bounds } from '../geometry/bounds';
import { intersects } from '../geometry/bounds';

interface Entry { readonly bounds: Bounds; readonly level: number; readonly cells: readonly number[] }

const MIN_LEVEL = 5; // 32 world units
const OFFSET = 2 ** 25;
const keyOf = (ix: number, iy: number): number => (ix + OFFSET) * OFFSET * 2 + (iy + OFFSET);
const cellOf = (v: number, size: number): number => Math.max(-OFFSET, Math.min(OFFSET - 1, Math.floor(v / size)));

/**
 * Hash grid with one level per power of two. An item lives on the level whose
 * cells are at least as large as itself, so it never occupies more than four
 * cells and inserts, moves and removals are O(1) regardless of its size.
 */
export class HierarchicalGrid {
  private readonly entries = new Map<string, Entry>();
  private readonly levels = new Map<number, Map<number, Set<string>>>();

  get size(): number {
    return this.entries.size;
  }

  set(id: string, bounds: Bounds): void {
    const extent = Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, 1);
    const level = Math.max(MIN_LEVEL, Math.ceil(Math.log2(extent)));
    const size = 2 ** level;
    const cells: number[] = [];
    for (let x = cellOf(bounds.minX, size); x <= cellOf(bounds.maxX, size); x++) {
      for (let y = cellOf(bounds.minY, size); y <= cellOf(bounds.maxY, size); y++) cells.push(keyOf(x, y));
    }
    this.delete(id);
    this.entries.set(id, { bounds, level, cells });
    let grid = this.levels.get(level);
    if (!grid) this.levels.set(level, (grid = new Map()));
    for (const cell of cells) {
      const bucket = grid.get(cell);
      if (bucket) bucket.add(id);
      else grid.set(cell, new Set([id]));
    }
  }

  delete(id: string): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    this.entries.delete(id);
    const grid = this.levels.get(entry.level);
    if (!grid) return;
    for (const cell of entry.cells) {
      const bucket = grid.get(cell);
      bucket?.delete(id);
      if (bucket?.size === 0) grid.delete(cell);
    }
    if (grid.size === 0) this.levels.delete(entry.level);
  }

  query(area: Bounds): Set<string> {
    const out = new Set<string>();
    const visit = (bucket: Set<string>): void => {
      for (const id of bucket) if (!out.has(id) && intersects(this.entries.get(id)!.bounds, area)) out.add(id);
    };
    for (const [level, grid] of this.levels) {
      const size = 2 ** level;
      const x0 = cellOf(area.minX, size), x1 = cellOf(area.maxX, size);
      const y0 = cellOf(area.minY, size), y1 = cellOf(area.maxY, size);
      if ((x1 - x0 + 1) * (y1 - y0 + 1) > grid.size) {
        // Zoomed far out: walking the occupied cells beats walking the area.
        for (const bucket of grid.values()) visit(bucket);
        continue;
      }
      for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) {
          const bucket = grid.get(keyOf(x, y));
          if (bucket) visit(bucket);
        }
      }
    }
    return out;
  }
}
