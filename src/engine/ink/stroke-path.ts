import { getStroke } from 'perfect-freehand';
import type { StrokeElement } from '@/types/document';
import { BRUSH_SPECS } from './brushes';

export type StrokeShape = Pick<StrokeElement, 'brush' | 'size' | 'smoothing' | 'sensitivity' | 'taperStart' | 'taperEnd' | 'points'>;

type Polygon = readonly (readonly number[])[];

function thinningOf(s: StrokeShape): number {
  return Math.min(0.95, BRUSH_SPECS[s.brush].thinning * s.sensitivity);
}

function freehandOutline(s: StrokeShape): Polygon {
  const [taperStart, taperEnd] = BRUSH_SPECS[s.brush].taper;
  const input: number[][] = [];
  let length = 0;
  for (let i = 0; i < s.points.length; i += 3) {
    if (i > 0) length += Math.hypot(s.points[i] - s.points[i - 3], s.points[i + 1] - s.points[i - 2]);
    input.push([s.points[i], s.points[i + 1], s.points[i + 2]]);
  }
  // Short marks (dots, commas) must not taper away to nothing.
  const taper = (multiple: number, on: boolean): number => (on ? Math.min(multiple * s.size, length * 0.35) : 0);
  return getStroke(input, {
    size: s.size,
    thinning: thinningOf(s),
    smoothing: s.smoothing,
    streamline: 0, // Stabilisation is applied while capturing; see InkInput.
    simulatePressure: false,
    start: { taper: taper(taperStart, s.taperStart), cap: true },
    end: { taper: taper(taperEnd, s.taperEnd), cap: true },
    last: true,
  });
}

/** Sweeps a flat nib along the stroke. Every quad is wound the same way so nonzero fill unions them. */
function nibOutlines(s: StrokeShape, angle: number): Polygon[] {
  const thinning = thinningOf(s);
  const nib = (i: number): [number, number, number, number] => {
    const r = (s.size / 2) * (1 - thinning * (1 - s.points[i + 2]));
    const [x, y] = [s.points[i], s.points[i + 1]];
    const [dx, dy] = [Math.cos(angle) * r, Math.sin(angle) * r];
    // The nib has a little thickness so strokes along its edge stay visible.
    return [x - dx, y - dy, x + dx, y + dy];
  };
  const t = Math.max(s.size * 0.07, 0.2);
  const [ox, oy] = [-Math.sin(angle) * t, Math.cos(angle) * t];
  const quads: Polygon[] = [];
  const push = (q: number[][]): void => {
    let area = 0;
    for (let i = 0; i < 4; i++) area += q[i][0] * q[(i + 1) % 4][1] - q[(i + 1) % 4][0] * q[i][1];
    quads.push(area < 0 ? q.reverse() : q);
  };
  for (let i = 0; i < s.points.length; i += 3) {
    const [ax, ay, bx, by] = nib(i);
    push([[ax - ox, ay - oy], [bx - ox, by - oy], [bx + ox, by + oy], [ax + ox, ay + oy]]);
    if (i === 0) continue;
    const [px, py, qx, qy] = nib(i - 3);
    for (const side of [-1, 1]) {
      push([[px + ox * side, py + oy * side], [qx + ox * side, qy + oy * side], [bx + ox * side, by + oy * side], [ax + ox * side, ay + oy * side]]);
    }
  }
  return quads;
}

const n = (v: number): string => v.toFixed(3);

/** SVG path data for a stroke, in element-local coordinates. */
export function strokePathData(s: StrokeShape): string {
  if (s.points.length === 0) return '';
  const spec = BRUSH_SPECS[s.brush];
  if (spec.nibAngle !== undefined) {
    return nibOutlines(s, spec.nibAngle).map((q) => `M${q.map((p) => `${n(p[0])} ${n(p[1])}`).join('L')}Z`).join('');
  }
  if (s.points.length === 3) {
    const r = Math.max(0.05, s.size * (0.5 - thinningOf(s) * (0.5 - s.points[2])));
    const [x, y] = s.points;
    return `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(r * 2)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-r * 2)} 0Z`;
  }
  const o = freehandOutline(s);
  if (o.length < 3) return '';
  // Quadratics through edge midpoints turn the polygon into a smooth contour.
  let d = `M${n((o[0][0] + o[1][0]) / 2)} ${n((o[0][1] + o[1][1]) / 2)}`;
  for (let i = 1; i <= o.length; i++) {
    const a = o[i % o.length];
    const b = o[(i + 1) % o.length];
    d += `Q${n(a[0])} ${n(a[1])} ${n((a[0] + b[0]) / 2)} ${n((a[1] + b[1]) / 2)}`;
  }
  return `${d}Z`;
}

interface CachedPath { readonly key: string; readonly path: Path2D }
// Keyed on the points array, which survives moves, rotations and recoloring.
const outlines = new WeakMap<readonly number[], CachedPath>();
const centrelines = new WeakMap<readonly number[], Path2D>();

export function strokePath(el: StrokeElement): Path2D {
  const key = `${el.brush}|${el.size}|${el.smoothing}|${el.sensitivity}|${el.taperStart}|${el.taperEnd}`;
  const hit = outlines.get(el.points);
  if (hit?.key === key) return hit.path;
  const path = new Path2D(strokePathData(el));
  outlines.set(el.points, { key, path });
  return path;
}

/** Cheap stand-in for strokes that are about a pixel wide on screen. */
export function strokeCentreline(el: StrokeElement): Path2D {
  let path = centrelines.get(el.points);
  if (!path) {
    path = new Path2D();
    const count = el.points.length / 3;
    const step = Math.max(1, Math.floor(count / 24));
    path.moveTo(el.points[0], el.points[1]);
    for (let i = step; i < count - 1; i += step) path.lineTo(el.points[i * 3], el.points[i * 3 + 1]);
    path.lineTo(el.points[(count - 1) * 3] + 0.01, el.points[(count - 1) * 3 + 1]);
    centrelines.set(el.points, path);
  }
  return path;
}
