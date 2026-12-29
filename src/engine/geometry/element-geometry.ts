import type { InkElement } from '@/types/document';
import { boxBounds, boxCenter, expand, union, type Bounds, type Box } from './bounds';
import { sampleCurve, worldCurve } from './line';
import { shapePolygon } from './shapes';
import { rotateAbout, type Vec } from './vec';

const boundsCache = new WeakMap<InkElement, Bounds>();

/** World-space AABB of the element's geometry (without stroke thickness). */
export function elementBounds(el: InkElement): Bounds {
  let b = boundsCache.get(el);
  if (!b) boundsCache.set(el, (b = boxBounds(el)));
  return b;
}

/** How far paint extends past the geometric box. */
export function paintPadding(el: InkElement): number {
  switch (el.type) {
    case 'stroke': return el.size + 1;
    case 'shape': return el.strokeWidth + 1;
    case 'line': return el.strokeWidth * 6 + 8;
    case 'sticky': return 18;
    case 'text': return el.fontSize * 0.35;
    case 'image': case 'frame': return 2;
  }
}

/** World-space AABB of everything the element can paint. */
export const paintBounds = (el: InkElement): Bounds => expand(elementBounds(el), paintPadding(el));

/** Half the visible ink thickness; selection boxes grow by this. */
export const inkMargin = (el: InkElement): number =>
  el.type === 'stroke' ? el.size / 2 : el.type === 'line' || el.type === 'shape' ? el.strokeWidth / 2 : 0;

export function visualBounds(elements: Iterable<InkElement>): Bounds | null {
  let out: Bounds | null = null;
  for (const el of elements) {
    const b = expand(elementBounds(el), inkMargin(el));
    out = out ? union(out, b) : b;
  }
  return out;
}

/** The box selection handles operate on: oriented for one element, axis-aligned for many. */
export function selectionBox(elements: readonly InkElement[]): Box | null {
  if (elements.length === 0) return null;
  const [first] = elements;
  if (elements.length === 1) return { x: first.x, y: first.y, w: first.w, h: first.h, rotation: first.rotation };
  const b = elements.map(elementBounds).reduce(union);
  return { x: b.minX, y: b.minY, w: b.maxX - b.minX, h: b.maxY - b.minY, rotation: 0 };
}

export interface Outline {
  readonly points: readonly Vec[];
  readonly closed: boolean;
  /** Whether the interior counts as part of the element. */
  readonly solid: boolean;
  /** Extra reach around the path. */
  readonly margin: number;
}

const outlineCache = new WeakMap<InkElement, Outline>();

/** World-space outline used by every hit test. */
export function elementOutline(el: InkElement): Outline {
  const cached = outlineCache.get(el);
  if (cached) return cached;
  const center = boxCenter(el);
  const toWorld = (p: Vec): Vec => rotateAbout({ x: el.x + p.x, y: el.y + p.y }, center, el.rotation);
  let outline: Outline;
  if (el.type === 'stroke') {
    const points: Vec[] = [];
    for (let i = 0; i < el.points.length; i += 3) points.push(toWorld({ x: el.points[i], y: el.points[i + 1] }));
    outline = { points, closed: false, solid: false, margin: el.size / 2 };
  } else if (el.type === 'line') {
    outline = { points: sampleCurve(worldCurve(el)), closed: false, solid: false, margin: el.strokeWidth / 2 };
  } else if (el.type === 'shape') {
    outline = {
      points: shapePolygon(el.shape, el.w, el.h, el.flipY).map(toWorld), closed: true,
      solid: el.fill !== 'none' || el.text !== '', margin: el.strokeWidth / 2,
    };
  } else {
    outline = { points: shapePolygon('rectangle', el.w, el.h).map(toWorld), closed: true, solid: el.type !== 'frame', margin: 0 };
  }
  outlineCache.set(el, outline);
  return outline;
}
