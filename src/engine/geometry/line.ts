import type { LineElement } from '@/types/document';
import { boundsOf } from './bounds';
import type { Vec } from './vec';

/** Quadratic Bézier described by its endpoints and a midpoint offset. */
export interface Curve {
  readonly a: Vec;
  readonly b: Vec;
  readonly bend: number;
}

export type LineGeometry = Pick<LineElement, 'x' | 'y' | 'w' | 'h' | 'rotation' | 'start' | 'end' | 'bend'>;

function normal({ a, b }: Curve): Vec {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
}

/** The point the curve passes through at t = 0.5. */
export function curveMid(c: Curve): Vec {
  const n = normal(c);
  return { x: (c.a.x + c.b.x) / 2 + n.x * c.bend, y: (c.a.y + c.b.y) / 2 + n.y * c.bend };
}

export function curveControl(c: Curve): Vec {
  const n = normal(c);
  return { x: (c.a.x + c.b.x) / 2 + n.x * c.bend * 2, y: (c.a.y + c.b.y) / 2 + n.y * c.bend * 2 };
}

/** Signed distance of `p` from the chord, i.e. the bend that would reach it. */
export function bendThrough(a: Vec, b: Vec, p: Vec): number {
  const n = normal({ a, b, bend: 0 });
  return (p.x - (a.x + b.x) / 2) * n.x + (p.y - (a.y + b.y) / 2) * n.y;
}

export function sampleCurve(c: Curve, segments = 24): Vec[] {
  if (Math.abs(c.bend) < 1e-6) return [c.a, c.b];
  const q = curveControl(c);
  const out: Vec[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const u = 1 - t;
    out.push({
      x: u * u * c.a.x + 2 * u * t * q.x + t * t * c.b.x,
      y: u * u * c.a.y + 2 * u * t * q.y + t * t * c.b.y,
    });
  }
  return out;
}

export function lineGeometry(c: Curve): LineGeometry {
  const b = boundsOf(sampleCurve(c));
  return {
    x: b.minX, y: b.minY, w: b.maxX - b.minX, h: b.maxY - b.minY, rotation: 0,
    start: [c.a.x - b.minX, c.a.y - b.minY],
    end: [c.b.x - b.minX, c.b.y - b.minY],
    bend: c.bend,
  };
}

export const worldCurve = (el: LineElement): Curve => ({
  a: { x: el.x + el.start[0], y: el.y + el.start[1] },
  b: { x: el.x + el.end[0], y: el.y + el.end[1] },
  bend: el.bend,
});
