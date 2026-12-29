import type { InkElement } from '@/types/document';
import { boxCenter, union, type Bounds } from '../geometry/bounds';
import { elementBounds } from '../geometry/element-geometry';
import { lineGeometry, worldCurve } from '../geometry/line';
import { normalizeAngle, translateElement } from '../geometry/transform';
import type { Updates } from './element-ops';

export type Alignment = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
export type Axis = 'horizontal' | 'vertical';

interface Unit { readonly elements: readonly InkElement[]; readonly bounds: Bounds }

/** Groups move as one when aligning, so each counts as a single unit. */
export function arrangeUnits(elements: readonly InkElement[]): Unit[] {
  const units = new Map<string, InkElement[]>();
  for (const el of elements) {
    const key = el.groups.at(-1) ?? el.id;
    const unit = units.get(key);
    if (unit) unit.push(el);
    else units.set(key, [el]);
  }
  return Array.from(units.values(), (els) => ({ elements: els, bounds: els.map(elementBounds).reduce(union) }));
}

const shift = (unit: Unit, dx: number, dy: number): Updates => unit.elements.map((el) => [el.id, translateElement(el, dx, dy)]);

export function align(elements: readonly InkElement[], to: Alignment): Updates {
  const units = arrangeUnits(elements);
  if (units.length < 2) return [];
  const all = units.map((u) => u.bounds).reduce(union);
  return units.flatMap((u) => {
    const b = u.bounds;
    switch (to) {
      case 'left': return shift(u, all.minX - b.minX, 0);
      case 'right': return shift(u, all.maxX - b.maxX, 0);
      case 'center': return shift(u, (all.minX + all.maxX - b.minX - b.maxX) / 2, 0);
      case 'top': return shift(u, 0, all.minY - b.minY);
      case 'bottom': return shift(u, 0, all.maxY - b.maxY);
      case 'middle': return shift(u, 0, (all.minY + all.maxY - b.minY - b.maxY) / 2);
    }
  });
}

/** Equalises the gaps between units; the outermost two stay in place. */
export function distribute(elements: readonly InkElement[], axis: Axis): Updates {
  const read = (b: Bounds): [number, number] => (axis === 'horizontal' ? [b.minX, b.maxX] : [b.minY, b.maxY]);
  const units = arrangeUnits(elements).sort((a, b) => read(a.bounds)[0] + read(a.bounds)[1] - read(b.bounds)[0] - read(b.bounds)[1]);
  if (units.length < 3) return [];
  const start = read(units[0].bounds)[0];
  const end = read(units[units.length - 1].bounds)[1];
  const filled = units.reduce((sum, u) => sum + read(u.bounds)[1] - read(u.bounds)[0], 0);
  const gap = (end - start - filled) / (units.length - 1);
  let at = start;
  return units.flatMap((u) => {
    const [min, max] = read(u.bounds);
    const d = at - min;
    at += max - min + gap;
    return axis === 'horizontal' ? shift(u, d, 0) : shift(u, 0, d);
  });
}

/** Mirrors the selection about its own centre. Text stays readable. */
export function flip(elements: readonly InkElement[], axis: Axis): Updates {
  const b = elements.map(elementBounds).reduce(union);
  const horizontal = axis === 'horizontal';
  const mirror = (v: number, across: boolean): number => (!across ? v : horizontal ? b.minX + b.maxX - v : b.minY + b.maxY - v);
  return elements.map((el) => {
    if (el.type === 'line') {
      const c = worldCurve(el);
      const at = (p: { x: number; y: number }) => ({ x: mirror(p.x, horizontal), y: mirror(p.y, !horizontal) });
      return [el.id, { ...el, ...lineGeometry({ a: at(c.a), b: at(c.b), bend: -c.bend }) }];
    }
    const c = boxCenter(el);
    const placed = { x: mirror(c.x, horizontal) - el.w / 2, y: mirror(c.y, !horizontal) - el.h / 2, rotation: normalizeAngle(-el.rotation) };
    if (el.type === 'stroke') {
      const points = el.points.map((v, i) => (horizontal && i % 3 === 0 ? el.w - v : !horizontal && i % 3 === 1 ? el.h - v : v));
      return [el.id, { ...el, ...placed, points }];
    }
    if (el.type === 'image') return [el.id, { ...el, ...placed, ...(horizontal ? { flipX: !el.flipX } : { flipY: !el.flipY }) }];
    if (el.type === 'shape' && !horizontal) return [el.id, { ...el, ...placed, flipY: !el.flipY }];
    return [el.id, { ...el, ...placed }];
  });
}
