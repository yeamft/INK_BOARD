import { describe, expect, it } from 'vitest';
import { Camera, MAX_ZOOM, MIN_ZOOM } from '@/engine/camera/camera';
import { boxCenter, boxCorners } from '@/engine/geometry/bounds';
import { elementBounds, selectionBox } from '@/engine/geometry/element-geometry';
import { elementInMarquee, hitElement } from '@/engine/geometry/hit-test';
import { bendThrough, curveMid, worldCurve } from '@/engine/geometry/line';
import { resizeBox, resizeElement, rotateElement } from '@/engine/geometry/transform';
import { gridStep } from '@/engine/renderer/draw-background';
import { HierarchicalGrid } from '@/engine/spatial-index/hierarchical-grid';
import { line, rect, stroke } from './factories';

describe('camera', () => {
  it.each([0.05, 0.3, 1, 7.5, 32])('round-trips world and screen coordinates at zoom %d', (zoom) => {
    const camera = new Camera(() => {});
    camera.set({ x: -1234.5, y: 987.25, zoom });
    const p = { x: 321, y: 654 };
    const back = camera.toScreen(camera.toWorld(p));
    expect(back.x).toBeCloseTo(p.x, 6);
    expect(back.y).toBeCloseTo(p.y, 6);
  });

  it('keeps the point under the cursor still while zooming', () => {
    const camera = new Camera(() => {});
    camera.set({ x: 40, y: -10, zoom: 1.3 });
    const anchor = { x: 412, y: 233 };
    const before = camera.toWorld(anchor);
    for (const zoom of [0.2, 5, 31, 0.07]) camera.zoomAt(anchor, zoom);
    expect(camera.toWorld(anchor).x).toBeCloseTo(before.x, 6);
    expect(camera.toWorld(anchor).y).toBeCloseTo(before.y, 6);
  });

  it('clamps zoom without drifting', () => {
    const camera = new Camera(() => {});
    const anchor = { x: 100, y: 100 };
    const before = camera.toWorld(anchor);
    camera.zoomAt(anchor, 1000);
    expect(camera.zoom).toBe(MAX_ZOOM);
    camera.zoomAt(anchor, 0);
    expect(camera.zoom).toBe(MIN_ZOOM);
    expect(camera.toWorld(anchor).x).toBeCloseTo(before.x, 6);
  });
});

it('grid spacing stays between 18 and 36 pixels at every zoom', () => {
  for (let zoom = MIN_ZOOM; zoom <= MAX_ZOOM; zoom *= 1.07) {
    const px = gridStep(zoom) * zoom;
    expect(px).toBeGreaterThanOrEqual(18 - 1e-9);
    expect(px).toBeLessThan(36 + 1e-9);
  }
});

describe('hit testing', () => {
  it('hits the outline but not the inside of an unfilled shape', () => {
    const el = rect(0, 0, 100, 100);
    expect(hitElement(el, { x: 0, y: 50 }, 4)).toBe(true);
    expect(hitElement(el, { x: 50, y: 50 }, 4)).toBe(false);
    expect(hitElement({ ...el, fill: '#FFFFFF' }, { x: 50, y: 50 }, 4)).toBe(true);
  });

  it('respects rotation', () => {
    const el = rect(0, 0, 200, 20, { fill: '#FFFFFF', rotation: Math.PI / 2 });
    expect(hitElement(el, { x: 100, y: 90 }, 1)).toBe(true);
    expect(hitElement(el, { x: 10, y: 10 }, 1)).toBe(false);
  });

  it('follows bent lines and single-point strokes', () => {
    const el = line(0, 0, 100, 0, 30);
    expect(hitElement(el, curveMid(worldCurve(el)), 2)).toBe(true);
    expect(hitElement(el, { x: 50, y: 0 }, 2)).toBe(false);
    expect(hitElement(stroke([[5, 5]]), { x: 6, y: 5 }, 1)).toBe(true);
  });

  it('marquee needs to touch visible ink', () => {
    const el = rect(0, 0, 100, 100);
    expect(elementInMarquee(el, { minX: 20, minY: 20, maxX: 40, maxY: 40 })).toBe(false);
    expect(elementInMarquee(el, { minX: -5, minY: 20, maxX: 40, maxY: 40 })).toBe(true);
    expect(elementInMarquee(el, { minX: -5, minY: -5, maxX: 105, maxY: 105 })).toBe(true);
  });
});

describe('transforms', () => {
  const free = { lockAspect: false, fromCenter: false };

  it('keeps the opposite corner anchored when resizing a rotated element', () => {
    const el = rect(10, 20, 100, 60, { rotation: 0.6 });
    const box = selectionBox([el])!;
    const to = resizeBox(box, { x: 1, y: 1 }, { x: 37, y: -12 }, free);
    const next = resizeElement(el, box, to, { x: 1, y: 1 });
    const [before] = boxCorners(el);
    const [after] = boxCorners(next);
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
  });

  it('never collapses or inverts', () => {
    const el = rect(0, 0, 50, 50);
    const box = selectionBox([el])!;
    const next = resizeElement(el, box, resizeBox(box, { x: 1, y: 1 }, { x: -500, y: -500 }, free), { x: 1, y: 1 });
    expect(next.w).toBeGreaterThan(0);
    expect(next.h).toBeGreaterThan(0);
  });

  it('scales handwriting points and thickness together', () => {
    const el = stroke([[0, 0], [50, 20], [100, 100]]);
    const box = selectionBox([el])!;
    const next = resizeElement(el, box, resizeBox(box, { x: 1, y: 1 }, { x: 100, y: 100 }, { lockAspect: true, fromCenter: false }), { x: 1, y: 1 });
    if (next.type !== 'stroke') throw new Error('type changed');
    expect(next.size).toBeCloseTo(8);
    expect(next.points.slice(-3)).toEqual([200, 200, 0.5]);
  });

  it('a perfectly straight stroke survives resizing', () => {
    const el = stroke([[0, 0], [100, 0]]);
    const box = selectionBox([el])!;
    const next = resizeElement(el, box, resizeBox(box, { x: 1, y: 1 }, { x: 50, y: 50 }, free), { x: 1, y: 1 });
    expect(next.w).toBeCloseTo(150);
    expect(next.h).toBe(0);
  });

  it('a full turn returns to the start', () => {
    let el: ReturnType<typeof rotateElement> = rect(0, 0, 80, 40);
    const origin = { x: 300, y: 10 };
    for (let i = 0; i < 8; i++) el = rotateElement(el, origin, Math.PI / 4);
    expect(boxCenter(el).x).toBeCloseTo(40, 6);
    expect(el.rotation).toBeCloseTo(0, 6);
  });

  it('rotating a line keeps its length and bend', () => {
    const el = rotateElement(line(0, 0, 100, 0, 20), { x: 50, y: 0 }, Math.PI / 2);
    if (el.type !== 'line') throw new Error('type changed');
    const c = worldCurve(el);
    expect(Math.hypot(c.b.x - c.a.x, c.b.y - c.a.y)).toBeCloseTo(100);
    expect(bendThrough(c.a, c.b, curveMid(c))).toBeCloseTo(20);
    expect(elementBounds(el).maxX - elementBounds(el).minX).toBeCloseTo(20);
  });
});

it('spatial index agrees with brute force', () => {
  const index = new HierarchicalGrid();
  let seed = 42;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const items = new Map<string, { minX: number; minY: number; maxX: number; maxY: number }>();
  const box = (span: number) => {
    const x = (random() - 0.5) * 20000, y = (random() - 0.5) * 20000, w = random() ** 4 * span, h = random() ** 4 * span;
    return { minX: x, minY: y, maxX: x + w, maxY: y + h };
  };
  for (let i = 0; i < 2000; i++) {
    const id = `i${i % 1500}`; // Re-inserting an id moves it.
    const b = box(6000);
    items.set(id, b);
    index.set(id, b);
  }
  for (let i = 0; i < 300; i++) {
    items.delete(`i${i}`);
    index.delete(`i${i}`);
  }
  for (let i = 0; i < 200; i++) {
    const q = box(12000);
    const expected = [...items].filter(([, b]) => b.minX <= q.maxX && b.maxX >= q.minX && b.minY <= q.maxY && b.maxY >= q.minY).map(([id]) => id).sort();
    expect([...index.query(q)].sort()).toEqual(expected);
  }
  expect(index.size).toBe(1200);
});
