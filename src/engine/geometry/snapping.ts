import type { Bounds } from './bounds';

export type Guide =
  /** Alignment line shared by the moving box and a neighbour. */
  | { readonly kind: 'line'; readonly axis: 'x' | 'y'; readonly at: number; readonly from: number; readonly to: number }
  /** One of a run of equal gaps. */
  | { readonly kind: 'gap'; readonly axis: 'x' | 'y'; readonly from: number; readonly to: number; readonly at: number };

export interface SnapResult {
  readonly dx: number;
  readonly dy: number;
  readonly guides: readonly Guide[];
}

/** One-dimensional view of a box: extent along the axis and across it. */
interface Span { readonly min: number; readonly max: number; readonly crossMin: number; readonly crossMax: number }

const spanOf = (b: Bounds, axis: 'x' | 'y'): Span =>
  axis === 'x' ? { min: b.minX, max: b.maxX, crossMin: b.minY, crossMax: b.maxY } : { min: b.minY, max: b.maxY, crossMin: b.minX, crossMax: b.maxX };

const stops = (s: Span): [number, number, number] => [s.min, (s.min + s.max) / 2, s.max];
const EPSILON = 1e-6;

/** Parts of the moving box that may snap; resizing only moves some edges. */
export type SnapEdges = readonly ('min' | 'mid' | 'max')[];
const ALL: SnapEdges = ['min', 'mid', 'max'];
const INDEX = { min: 0, mid: 1, max: 2 } as const;

function snapAxis(box: Span, others: readonly Span[], axis: 'x' | 'y', threshold: number, edges: SnapEdges): { delta: number; guides: Guide[] } {
  const own = edges.map((e) => stops(box)[INDEX[e]]);
  let delta = Infinity;
  for (const other of others) {
    for (const target of stops(other)) for (const v of own) if (Math.abs(target - v) < Math.abs(delta)) delta = target - v;
  }
  if (Math.abs(delta) <= threshold) {
    const guides = new Map<number, { from: number; to: number }>();
    for (const other of others) {
      for (const target of stops(other)) {
        if (!own.some((v) => Math.abs(v + delta - target) < EPSILON)) continue;
        const key = Math.round(target * 1e4) / 1e4;
        const g = guides.get(key) ?? { from: box.crossMin, to: box.crossMax };
        guides.set(key, { from: Math.min(g.from, other.crossMin), to: Math.max(g.to, other.crossMax) });
      }
    }
    return { delta, guides: Array.from(guides, ([at, g]) => ({ kind: 'line', axis, at, ...g })) };
  }
  return edges === ALL ? snapGaps(box, others, axis, threshold) : { delta: 0, guides: [] };
}

/** Matches the gap to a neighbour with a gap that already exists beside it. */
function snapGaps(box: Span, others: readonly Span[], axis: 'x' | 'y', threshold: number): { delta: number; guides: Guide[] } {
  const row = others.filter((o) => o.crossMin < box.crossMax && o.crossMax > box.crossMin).sort((a, b) => a.min - b.min);
  const mid = (box.min + box.max) / 2;
  const before = row.filter((o) => (o.min + o.max) / 2 < mid);
  const after = row.filter((o) => (o.min + o.max) / 2 >= mid);
  const [left, left2] = [before.at(-1), before.at(-2)];
  const [right, right2] = [after[0], after[1]];
  const size = box.max - box.min;
  const options: { min: number; gaps: [Span, Span][] }[] = [];
  const at = (min: number): Span => ({ ...box, min, max: min + size });
  if (left && right && right.min - left.max > size) {
    const min = (left.max + right.min - size) / 2;
    options.push({ min, gaps: [[left, at(min)], [at(min), right]] });
  }
  if (left && left2 && left.min > left2.max) {
    const min = left.max + (left.min - left2.max);
    options.push({ min, gaps: [[left2, left], [left, at(min)]] });
  }
  if (right && right2 && right2.min > right.max) {
    const min = right.min - (right2.min - right.max) - size;
    options.push({ min, gaps: [[at(min), right], [right, right2]] });
  }
  const best = options.sort((a, b) => Math.abs(a.min - box.min) - Math.abs(b.min - box.min))[0];
  if (!best || Math.abs(best.min - box.min) > threshold) return { delta: 0, guides: [] };
  const across = (box.crossMin + box.crossMax) / 2;
  return { delta: best.min - box.min, guides: best.gaps.map(([a, b]) => ({ kind: 'gap', axis, from: a.max, to: b.min, at: across })) };
}

/** Finds the nearest alignment or equal spacing within `threshold` on each axis. */
export function snapBounds(box: Bounds, others: readonly Bounds[], threshold: number, edges: { x: SnapEdges; y: SnapEdges } = { x: ALL, y: ALL }): SnapResult {
  const x = edges.x.length ? snapAxis(spanOf(box, 'x'), others.map((o) => spanOf(o, 'x')), 'x', threshold, edges.x) : { delta: 0, guides: [] };
  const y = edges.y.length ? snapAxis(spanOf(box, 'y'), others.map((o) => spanOf(o, 'y')), 'y', threshold, edges.y) : { delta: 0, guides: [] };
  // Guides were measured before the other axis moved; shift their extents along.
  const settle = (g: Guide): Guide => {
    const shift = g.axis === 'x' ? y.delta : x.delta;
    return g.kind === 'gap' ? { ...g, at: g.at + shift } : { ...g, from: Math.min(g.from, g.from + shift), to: Math.max(g.to, g.to + shift) };
  };
  return { dx: x.delta, dy: y.delta, guides: [...x.guides, ...y.guides].map(settle) };
}
