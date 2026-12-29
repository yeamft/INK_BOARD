import { rotateAbout, type Vec } from './vec';

export interface Bounds {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly rotation: number;
}

export const boundsOf = (points: readonly Vec[]): Bounds => {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
};

export const intersects = (a: Bounds, b: Bounds): boolean =>
  a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;

export const containsPoint = (b: Bounds, p: Vec): boolean =>
  p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY;

export const containsBounds = (outer: Bounds, inner: Bounds): boolean =>
  inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minY >= outer.minY && inner.maxY <= outer.maxY;

export const expand = (b: Bounds, by: number): Bounds => ({
  minX: b.minX - by, minY: b.minY - by, maxX: b.maxX + by, maxY: b.maxY + by,
});

export const union = (a: Bounds, b: Bounds): Bounds => ({
  minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY),
  maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY),
});

export const boxCenter = (b: Box): Vec => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

/** Corners clockwise from the top-left, with rotation applied. */
export function boxCorners(b: Box): [Vec, Vec, Vec, Vec] {
  const c = boxCenter(b);
  return [
    rotateAbout({ x: b.x, y: b.y }, c, b.rotation),
    rotateAbout({ x: b.x + b.w, y: b.y }, c, b.rotation),
    rotateAbout({ x: b.x + b.w, y: b.y + b.h }, c, b.rotation),
    rotateAbout({ x: b.x, y: b.y + b.h }, c, b.rotation),
  ];
}

export const boxBounds = (b: Box): Bounds =>
  b.rotation === 0
    ? { minX: b.x, minY: b.y, maxX: b.x + b.w, maxY: b.y + b.h }
    : boundsOf(boxCorners(b));
