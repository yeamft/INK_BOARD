import { describe, expect, it } from 'vitest';
import { InkInput } from '@/engine/ink/ink-input';
import { splitStroke } from '@/engine/ink/split-stroke';
import { strokePathData } from '@/engine/ink/stroke-path';
import { BRUSHES } from '@/types/document';
import { DEFAULT_STYLES } from '@/types/tools';
import { stroke } from './factories';

const pen = DEFAULT_STYLES.pen;
const feed = (input: InkInput, n: number, pressure: number | null = null) => {
  for (let i = 0; i <= n; i++) input.add({ x: (i / n) * 200, y: Math.sin((i / n) * 6) * 40, pressure, tilt: 0, time: (i / n) * 400 });
  input.finish();
  return input.snapshot(false);
};

describe('ink capture', () => {
  it('starts and ends where the pointer did', () => {
    for (const stabilization of [0, 0.3, 1]) {
      const points = feed(new InkInput({ ...pen, stabilization }, 1), 60);
      expect(points[0]).toBeCloseTo(0);
      expect(Math.hypot(points.at(-3)! - 200, points.at(-2)! - Math.sin(6) * 40)).toBeLessThan(1);
    }
  });

  it('gives the same curve at different sampling rates', () => {
    const slow = feed(new InkInput(pen, 1), 100);
    const fast = feed(new InkInput(pen, 1), 800);
    for (let i = 0; i < slow.length; i += 30) {
      let nearest = Infinity;
      for (let j = 0; j < fast.length; j += 3) nearest = Math.min(nearest, Math.hypot(slow[i] - fast[j], slow[i + 1] - fast[j + 1]));
      expect(nearest).toBeLessThan(2.5);
    }
  });

  it('keeps more detail when zoomed in', () => {
    expect(feed(new InkInput(pen, 8), 400).length).toBeGreaterThan(feed(new InkInput(pen, 1), 400).length * 3);
  });

  it('applies the pressure curve to real pressure only', () => {
    const last = (curve: number) => feed(new InkInput({ ...pen, pressureCurve: curve }, 1), 80, 0.4).at(-1)!;
    expect(last(-0.8)).toBeGreaterThan(last(0));
    expect(last(0.8)).toBeLessThan(last(0));
    expect(last(0)).toBeCloseTo(0.4, 2);
  });
});

describe('stroke outlines', () => {
  it.each(BRUSHES)('%s draws dots, short marks and long strokes', (brush) => {
    for (const points of [[[0, 0]], [[0, 0], [1, 1]], Array.from({ length: 80 }, (_, i) => [i * 3, Math.sin(i / 5) * 20])] as [number, number][][]) {
      const d = strokePathData(stroke(points, { brush, size: 8 }));
      expect(d).toMatch(/^M/);
      expect(d).not.toMatch(/NaN|Infinity/);
    }
  });
});

describe('partial erasing', () => {
  const el = stroke(Array.from({ length: 51 }, (_, i) => [i * 2, 0] as const));

  it('cuts a clean gap out of the middle', () => {
    const pieces = splitStroke(el, { x: 50, y: 0 }, 8)!;
    expect(pieces).toHaveLength(2);
    expect(pieces[0].x + pieces[0].w).toBeCloseTo(40, 1); // 8 radius + 2 half thickness
    expect(pieces[1].x).toBeCloseTo(60, 1);
    expect(pieces[0]).toMatchObject({ taperStart: true, taperEnd: false });
    expect(pieces[1]).toMatchObject({ taperStart: false, taperEnd: true });
  });

  it('trims ends, removes covered strokes and ignores misses', () => {
    expect(splitStroke(el, { x: 0, y: 0 }, 10)).toHaveLength(1);
    expect(splitStroke(el, { x: 50, y: 0 }, 500)).toEqual([]);
    expect(splitStroke(el, { x: 50, y: 60 }, 10)).toBeNull();
  });

  it('cuts sparse segments that pass through the eraser', () => {
    const pieces = splitStroke(stroke([[0, 0], [100, 0]]), { x: 50, y: 0 }, 5)!;
    expect(pieces.map((p) => Math.round(p.w))).toEqual([43, 43]);
  });

  it('works on rotated strokes', () => {
    const pieces = splitStroke({ ...el, rotation: Math.PI / 2 }, { x: 50, y: 0 }, 8)!;
    expect(pieces).toHaveLength(2);
    expect(pieces[0].w).toBeLessThan(0.01);
    expect(pieces[0].h).toBeCloseTo(40, 1);
  });
});
