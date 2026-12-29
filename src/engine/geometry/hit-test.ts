import type { InkElement } from '@/types/document';
import { containsBounds, containsPoint, type Bounds } from './bounds';
import { elementBounds, elementOutline } from './element-geometry';
import { distToSegment, type Vec } from './vec';

export function pointInPolygon(p: Vec, polygon: readonly Vec[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** True if a disc of `radius` around `p` touches the element. */
export function hitElement(el: InkElement, p: Vec, radius: number): boolean {
  const o = elementOutline(el);
  if (o.solid && pointInPolygon(p, o.points)) return true;
  const reach = radius + o.margin;
  const pts = o.points;
  if (pts.length === 1) return Math.hypot(pts[0].x - p.x, pts[0].y - p.y) <= reach;
  for (let i = o.closed ? 0 : 1; i < pts.length; i++) {
    const a = pts[i === 0 ? pts.length - 1 : i - 1];
    const b = pts[i];
    if (distToSegment(p.x, p.y, a.x, a.y, b.x, b.y) <= reach) return true;
  }
  return false;
}

/** Liang–Barsky segment/rectangle clipping test. */
export function segmentInBounds(a: Vec, b: Vec, r: Bounds): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  for (const [p, q] of [[-dx, a.x - r.minX], [dx, r.maxX - a.x], [-dy, a.y - r.minY], [dy, r.maxY - a.y]]) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const t = q / p;
      if (p < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
      if (t0 > t1) return false;
    }
  }
  return true;
}

export function elementInMarquee(el: InkElement, r: Bounds): boolean {
  if (containsBounds(r, elementBounds(el))) return true;
  const { points: pts, closed, solid } = elementOutline(el);
  if (pts.length === 1) return containsPoint(r, pts[0]);
  for (let i = closed ? 0 : 1; i < pts.length; i++) {
    if (segmentInBounds(pts[i === 0 ? pts.length - 1 : i - 1], pts[i], r)) return true;
  }
  return solid && pointInPolygon({ x: r.minX, y: r.minY }, pts);
}
