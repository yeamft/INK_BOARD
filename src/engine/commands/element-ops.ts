import type { InkElement } from '@/types/document';
import { createId } from '@/utils/id';
import { intersects } from '../geometry/bounds';
import { elementBounds, selectionBox } from '../geometry/element-geometry';
import { translateElement } from '../geometry/transform';
import type { Scene } from '../scene';

export type Updates = (readonly [string, InkElement | null])[];
export type Reorder = 'front' | 'forward' | 'backward' | 'back';

/** Moves `ids` within the paint order while keeping their relative order. */
export function reorder(scene: Scene, ids: ReadonlySet<string>, mode: Reorder): Updates {
  const all = scene.all();
  const moving = all.filter((el) => ids.has(el.id));
  const rest = all.filter((el) => !ids.has(el.id));
  if (moving.length === 0 || rest.length === 0) return [];
  // `slot` is the index in `rest` that the moved block is inserted before.
  let slot = mode === 'front' ? rest.length : 0;
  if (mode === 'forward' || mode === 'backward') {
    const box = elementBoundsOf(moving);
    const overlaps = (el: InkElement): boolean => intersects(elementBounds(el), box);
    if (mode === 'forward') {
      const top = all.indexOf(moving[moving.length - 1]);
      const next = all.slice(top + 1).find(overlaps);
      if (!next) return [];
      slot = rest.indexOf(next) + 1;
    } else {
      const next = all.slice(0, all.indexOf(moving[0])).findLast(overlaps);
      if (!next) return [];
      slot = rest.indexOf(next);
    }
  }
  return placeAt(rest, moving, slot);
}

/** Moves `ids` directly above `targetId`, or to the very back when it is null. */
export function reorderAbove(scene: Scene, ids: ReadonlySet<string>, targetId: string | null): Updates {
  const all = scene.all();
  const moving = all.filter((el) => ids.has(el.id));
  const rest = all.filter((el) => !ids.has(el.id));
  if (moving.length === 0 || rest.length === 0) return [];
  return placeAt(rest, moving, targetId === null ? 0 : rest.findIndex((el) => el.id === targetId) + 1);
}

/** Gives `moving` paint orders that put it before `rest[slot]`. */
function placeAt(rest: readonly InkElement[], moving: readonly InkElement[], slot: number): Updates {
  const below = rest[slot - 1]?.z ?? rest[0].z - moving.length - 1;
  const above = rest[slot]?.z ?? rest[rest.length - 1].z + moving.length + 1;
  const gap = (above - below) / (moving.length + 1);
  if (gap > 1e-6) return moving.map((el, i) => [el.id, { ...el, z: below + gap * (i + 1) }]);
  // Out of floating-point room: renumber the whole board.
  return [...rest.slice(0, slot), ...moving, ...rest.slice(slot)].map((el, i) => [el.id, { ...el, z: i + 1 }]);
}

function elementBoundsOf(elements: readonly InkElement[]): ReturnType<typeof elementBounds> {
  if (elements.length === 1) return elementBounds(elements[0]);
  const b = selectionBox(elements)!;
  return { minX: b.x, minY: b.y, maxX: b.x + b.w, maxY: b.y + b.h };
}

export function group(elements: readonly InkElement[]): Updates {
  const id = createId();
  return elements.map((el) => [el.id, { ...el, groups: [...el.groups, id] }]);
}

/** Dissolves the outermost group of each element. */
export const ungroup = (elements: readonly InkElement[]): Updates =>
  elements.filter((el) => el.groups.length > 0).map((el) => [el.id, { ...el, groups: el.groups.slice(0, -1) }]);

/** Copies with fresh ids, fresh groups and paint order above `topZ`. */
export function cloneElements(elements: readonly InkElement[], dx: number, dy: number, topZ: number): InkElement[] {
  const groups = new Map<string, string>();
  const regroup = (id: string): string => {
    const next = groups.get(id) ?? createId();
    groups.set(id, next);
    return next;
  };
  return elements.map((el, i) => ({ ...translateElement(el, dx, dy), id: createId(), z: topZ + 1 + i, groups: el.groups.map(regroup) }));
}

/** Adds every element sharing an outermost group with one of `ids`. */
export function expandGroups(scene: Scene, ids: Iterable<string>): Set<string> {
  const out = new Set<string>();
  const groups = new Set<string>();
  for (const id of ids) {
    out.add(id);
    const outer = scene.get(id)?.groups.at(-1);
    if (outer) groups.add(outer);
  }
  if (groups.size > 0) for (const el of scene.all()) if (groups.has(el.groups.at(-1) ?? '')) out.add(el.id);
  return out;
}
