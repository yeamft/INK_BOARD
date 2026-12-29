import type { StrokeElement } from '@/types/document';
import { createId } from '@/utils/id';
import { boxCenter } from '../geometry/bounds';
import { rotateAbout, type Vec } from '../geometry/vec';
import { strokeGeometry } from './ink-input';

/** Parameters where segment ab crosses the circle, limited to 0–1. */
function circleCrossings(ax: number, ay: number, bx: number, by: number, c: Vec, r: number): number[] {
  const dx = bx - ax, dy = by - ay, fx = ax - c.x, fy = ay - c.y;
  const a = dx * dx + dy * dy;
  const b = 2 * (fx * dx + fy * dy);
  const disc = b * b - 4 * a * (fx * fx + fy * fy - r * r);
  if (a === 0 || disc <= 0) return [];
  const root = Math.sqrt(disc);
  return [(-b - root) / (2 * a), (-b + root) / (2 * a)].filter((t) => t > 0 && t < 1);
}

/**
 * Cuts the part of a stroke covered by a disc. Returns the surviving pieces, or
 * null when the disc does not touch the stroke.
 */
export function splitStroke(el: StrokeElement, center: Vec, radius: number): StrokeElement[] | null {
  const origin = boxCenter(el);
  const reach = radius + el.size / 2;
  const world: number[] = [];
  for (let i = 0; i < el.points.length; i += 3) {
    const p = rotateAbout({ x: el.x + el.points[i], y: el.y + el.points[i + 1] }, origin, el.rotation);
    world.push(p.x, p.y, el.points[i + 2]);
  }
  const inside = (i: number): boolean => Math.hypot(world[i] - center.x, world[i + 1] - center.y) < reach;
  const pieces: { points: number[]; fromStart: boolean; toEnd: boolean }[] = [];
  let run: number[] = [];
  let fromStart = true;
  let cut = false;
  const close = (toEnd: boolean): void => {
    if (run.length > 0) pieces.push({ points: run, fromStart, toEnd });
    run = [];
    fromStart = false;
  };
  for (let i = 0; i < world.length; i += 3) {
    if (i > 0) {
      const [ax, ay, ap, bx, by, bp] = world.slice(i - 3, i + 3);
      let outside = !inside(i - 3);
      for (const t of circleCrossings(ax, ay, bx, by, center, reach)) {
        const at = [ax + (bx - ax) * t, ay + (by - ay) * t, ap + (bp - ap) * t];
        cut = true;
        if (outside) {
          run.push(...at);
          close(false);
        } else {
          run = at;
        }
        outside = !outside;
      }
    }
    if (inside(i)) {
      cut = true;
      if (run.length) close(false);
      fromStart = false;
    } else {
      run.push(world[i], world[i + 1], world[i + 2]);
    }
  }
  close(true);
  if (!cut) return null;
  return pieces
    .filter((p) => p.points.length >= 6)
    .map((p) => ({
      ...el, ...strokeGeometry(p.points), id: createId(), rotation: 0,
      taperStart: el.taperStart && p.fromStart, taperEnd: el.taperEnd && p.toEnd,
    }));
}
