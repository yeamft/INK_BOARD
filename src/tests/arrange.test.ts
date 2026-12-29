import { beforeEach, describe, expect, it } from 'vitest';
import { Engine } from '@/engine/engine';
import { newElement } from '@/engine/commands/new-element';
import { elementBounds, elementOutline } from '@/engine/geometry/element-geometry';
import { hitElement } from '@/engine/geometry/hit-test';
import { snapBounds } from '@/engine/geometry/snapping';
import { buildPdf } from '@/engine/serialization/export-pdf';
import { exportSvg } from '@/engine/serialization/export-svg';
import type { FrameElement, InkElement } from '@/types/document';
import { ids, line, rect, stroke, text } from './factories';

const box = (minX: number, minY: number, w = 100, h = 100) => ({ minX, minY, maxX: minX + w, maxY: minY + h });
const frame = (x: number, y: number, w: number, h: number, z: number): FrameElement => ({ ...newElement(z), type: 'frame', name: 'F', fill: 'auto', x, y, w, h });
let engine: Engine;
beforeEach(() => { engine = new Engine(); engine.setTool('select'); });
const at = (el: InkElement) => { const { x, y } = engine.scene.get(el.id)!; return [x, y]; };

describe('smart guides', () => {
  it('aligns edges and centers within the threshold only', () => {
    expect(snapBounds(box(203, 300), [box(200, 0)], 6)).toMatchObject({ dx: -3, dy: 0 });
    expect(snapBounds(box(212, 300, 80), [box(200, 0)], 6)).toMatchObject({ dx: -2 });
    expect(snapBounds(box(220, 330), [box(200, 0)], 6)).toEqual({ dx: 0, dy: 0, guides: [] });
  });

  it('matches equal spacing between and beside neighbors', () => {
    const between = snapBounds(box(253, 20), [box(0, 0), box(500, 0)], 6, undefined);
    expect(between.dx).toBe(-3);
    expect(between.guides.filter((g) => g.kind === 'gap')).toHaveLength(2);
    expect(snapBounds(box(304, 20), [box(0, 0), box(150, 0)], 6).dx).toBe(-4);
  });

  it('resizing snaps only the moving edge', () => {
    expect(snapBounds(box(3, 0, 194), [box(0, 300, 200)], 6, { x: ['max'], y: [] })).toMatchObject({ dx: 3, dy: 0 });
  });
});

describe('arranging', () => {
  it('aligns groups as one unit', () => {
    const [a, b, c] = [rect(0, 0, 10, 10, { groups: ['g'] }), rect(20, 0, 10, 10, { groups: ['g'] }), rect(100, 50, 10, 10)];
    engine.load([a, b, c], null);
    engine.selectAll();
    engine.alignSelection('right');
    expect([at(a), at(b), at(c)]).toEqual([[80, 0], [100, 0], [100, 50]]);
  });

  it('distributes with equal gaps', () => {
    const els = [rect(0, 0, 10, 10), rect(15, 0, 30, 10), rect(90, 0, 10, 10)];
    engine.load(els, null);
    engine.selectAll();
    engine.distributeSelection('horizontal');
    expect(els.map((el) => at(el)[0])).toEqual([0, 35, 90]);
  });

  it.each(['horizontal', 'vertical'] as const)('flipping twice %s restores everything', (axis) => {
    const els = [rect(0, 0, 50, 20, { shape: 'triangle', rotation: 0.4 }), stroke([[60, 5], [80, 40], [95, 10]]), line(0, 60, 50, 90, 12)];
    engine.load(els, null);
    engine.selectAll();
    engine.flipSelection(axis);
    expect(elementBounds(engine.scene.get(els[1].id)!)).not.toEqual(elementBounds(els[1]));
    engine.flipSelection(axis);
    for (const el of els) {
      const [a, b] = [elementOutline(el).points, elementOutline(engine.scene.get(el.id)!).points];
      a.forEach((p, i) => expect(Math.hypot(p.x - b[i].x, p.y - b[i].y)).toBeLessThan(1e-6));
    }
  });

  it('flips a triangle upside down, including its hit area', () => {
    const el = rect(0, 0, 100, 100, { shape: 'triangle', fill: '#FFFFFF' });
    engine.load([el], null);
    engine.selectAll();
    engine.flipSelection('vertical');
    expect(hitElement(engine.scene.get(el.id)!, { x: 5, y: 5 }, 1)).toBe(true);
    expect(hitElement(engine.scene.get(el.id)!, { x: 5, y: 95 }, 1)).toBe(false);
  });

  it('typed geometry moves, sizes and rotates about the right points', () => {
    const el = rect(10, 10, 100, 50);
    engine.load([el], null);
    engine.selectAll();
    engine.setSelectionBox({ x: 40 });
    engine.setSelectionBox({ w: 200 });
    expect(engine.scene.get(el.id)).toMatchObject({ x: 40, y: 10, w: 200, h: 50 });
    engine.setSelectionBox({ rotation: Math.PI / 2 });
    expect(engine.scene.get(el.id)).toMatchObject({ x: 40, y: 10, rotation: Math.PI / 2 });
  });

  it('drops layers where asked', () => {
    const [a, b, c, d] = [rect(0, 0, 1, 1), rect(0, 0, 1, 1), rect(0, 0, 1, 1), rect(0, 0, 1, 1)];
    engine.load([a, b, c, d], null);
    engine.moveLayers(new Set([a.id, d.id]), b.id);
    expect(ids(engine.scene.all())).toEqual([b.id, a.id, d.id, c.id]);
    engine.moveLayers(new Set([c.id]), null);
    expect(ids(engine.scene.all())).toEqual([c.id, b.id, a.id, d.id]);
  });
});

describe('locking and hiding', () => {
  it('protects locked elements from every edit but unlocking', () => {
    const [a, b] = [rect(0, 0, 10, 10, { fill: '#FFFFFF' }), rect(50, 0, 10, 10)];
    engine.load([a, b], null);
    engine.setFlags([a.id], { locked: true });
    engine.setSelection([a.id, b.id]);
    engine.nudge(5, 0);
    engine.updateSelection('Fade', (el) => ({ ...el, opacity: 0.1 }));
    engine.deleteSelection();
    expect(engine.scene.get(a.id)).toMatchObject({ x: 0, opacity: 1 });
    expect(engine.scene.has(b.id)).toBe(false);
    expect(engine.hit({ x: 5, y: 5 }, 2)).toBeNull();
    expect(engine.hit({ x: 5, y: 5 }, 2, true)?.id).toBe(a.id);
    engine.selectAll();
    expect(engine.selection.size).toBe(0);
  });

  it('hidden elements cannot be hit or selected', () => {
    const a = rect(0, 0, 10, 10, { fill: '#FFFFFF' });
    engine.load([a], null);
    engine.setSelection([a.id]);
    engine.setFlags([a.id], { hidden: true });
    expect(engine.selection.size).toBe(0);
    expect(engine.hit({ x: 5, y: 5 }, 2)).toBeNull();
    engine.undo();
    expect(engine.hit({ x: 5, y: 5 }, 2)?.id).toBe(a.id);
  });
});

describe('frames', () => {
  const setup = () => {
    const f = frame(0, 0, 200, 200, 0.5);
    const inside = rect(20, 20, 40, 40);
    const page = rect(0, 0, 200, 200, { locked: true, hidden: true });
    const outside = rect(500, 20, 40, 40);
    engine.load([f, inside, page, outside], null);
    engine.setSelection([f.id]);
    return { f, inside, page, outside };
  };

  it('carry their contents, even locked or hidden, when moved or aligned', () => {
    const { f, inside, page, outside } = setup();
    engine.nudge(10, 5);
    expect([at(f), at(inside), at(page), at(outside)]).toEqual([[10, 5], [30, 25], [10, 5], [500, 20]]);
    engine.setSelection([f.id, outside.id]);
    engine.alignSelection('right');
    expect([at(f)[0], at(inside)[0]]).toEqual([340, 360]);
  });

  it('duplicate and delete with contents; dissolving keeps them', () => {
    const { f, inside } = setup();
    engine.duplicateSelection();
    expect(engine.scene.size).toBe(7);
    engine.undo();
    engine.dissolveFrames();
    expect([engine.scene.has(f.id), engine.scene.has(inside.id)]).toEqual([false, true]);
    engine.undo();
    engine.deleteSelection();
    expect(engine.scene.size).toBe(1);
  });

  it('give adaptive ink a fixed color on fixed paper', () => {
    engine.load([{ ...frame(0, 0, 100, 100, 1), fill: '#FFFFFF' }, frame(200, 0, 100, 100, 2)], null);
    expect(engine.inkAt({ x: 50, y: 50 }, 'auto')).toBe('#18181B');
    expect(engine.inkAt({ x: 250, y: 50 }, 'auto')).toBe('auto');
    expect(engine.inkAt({ x: 50, y: 50 }, '#EF4444')).toBe('#EF4444');
  });
});

describe('vector and document export', () => {
  it('escapes text and stays well-formed', () => {
    const svg = exportSvg({ elements: [text('<script>&"\u0001'), rect(0, 0, 50, 50, { text: 'ሰላም' }), stroke([[0, 0], [9, 9]]), line(0, 0, 50, 5)] }, { theme: 'light', transparent: false });
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    expect(doc.querySelector('parsererror')).toBeNull();
    expect(doc.querySelector('script')).toBeNull();
    expect(doc.documentElement.textContent).toContain('<script>&"');
  });

  it('writes a PDF whose cross-reference table points at its objects', async () => {
    const page = { jpeg: new Uint8Array([255, 216, 255]), pixelWidth: 1, pixelHeight: 1, width: 72, height: 72 };
    const blob = buildPdf([page, page], 'ዕቅድ');
    const pdf = Array.from(new Uint8Array(await blob.arrayBuffer()), (b) => String.fromCharCode(b)).join('');
    const xref = Number(/startxref\n(\d+)/.exec(pdf)![1]);
    expect(pdf.slice(xref, xref + 4)).toBe('xref');
    const offsets = [...pdf.slice(xref).matchAll(/^(\d{10}) 00000 n/gm)].map((m) => Number(m[1]));
    offsets.forEach((offset, i) => expect(pdf.slice(offset).startsWith(`${i + 1} 0 obj`)).toBe(true));
    expect(offsets).toHaveLength(9);
  });
});
