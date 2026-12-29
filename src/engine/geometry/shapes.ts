import type { ShapeKind } from '@/types/document';
import type { Vec } from './vec';

type Unit = readonly (readonly [number, number])[];

const star: Unit = Array.from({ length: 10 }, (_, i) => {
  const r = i % 2 === 0 ? 1 : 0.45;
  const a = -Math.PI / 2 + (i * Math.PI) / 5;
  return [r * Math.cos(a), r * Math.sin(a)] as const;
});
// Stretch the star so that it fills its unit box exactly.
const sx = Math.max(...star.map((p) => p[0]));
const [minY, maxY] = [Math.min(...star.map((p) => p[1])), Math.max(...star.map((p) => p[1]))];

const UNIT: Partial<Record<ShapeKind, Unit>> = {
  triangle: [[0.5, 0], [1, 1], [0, 1]],
  diamond: [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]],
  hexagon: [[0.25, 0], [0.75, 0], [1, 0.5], [0.75, 1], [0.25, 1], [0, 0.5]],
  star: star.map(([x, y]) => [(x / sx + 1) / 2, (y - minY) / (maxY - minY)] as const),
};

const ELLIPSE_SEGMENTS = 48;

/** Outline in local coordinates, used for hit testing and polygon drawing. */
export function shapePolygon(kind: ShapeKind, w: number, h: number, flipY = false): Vec[] {
  if (kind === 'ellipse') {
    return Array.from({ length: ELLIPSE_SEGMENTS }, (_, i) => {
      const a = (i / ELLIPSE_SEGMENTS) * Math.PI * 2;
      return { x: (w / 2) * (1 + Math.cos(a)), y: (h / 2) * (1 + Math.sin(a)) };
    });
  }
  const unit = UNIT[kind];
  if (unit) return unit.map(([x, y]) => ({ x: x * w, y: (flipY ? 1 - y : y) * h }));
  return [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
}

export const cornerRadius = (kind: ShapeKind, w: number, h: number): number =>
  kind === 'rounded' ? Math.min(w, h) * 0.18 : kind === 'rectangle' ? Math.min(3, w / 2, h / 2) : 0;

export function traceShape(ctx: CanvasPath, kind: ShapeKind, w: number, h: number, flipY = false): void {
  if (kind === 'ellipse') {
    ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  } else if (kind === 'rectangle' || kind === 'rounded') {
    ctx.roundRect(0, 0, w, h, cornerRadius(kind, w, h));
  } else {
    shapePolygon(kind, w, h, flipY).forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
  }
}

/** Fraction of the box [x, y, w, h] that text may occupy inside each shape. */
const TEXT_AREA: Record<ShapeKind, readonly [number, number, number, number]> = {
  rectangle: [0, 0, 1, 1],
  rounded: [0.03, 0.03, 0.94, 0.94],
  ellipse: [0.146, 0.146, 0.708, 0.708],
  triangle: [0.25, 0.5, 0.5, 0.5],
  diamond: [0.25, 0.25, 0.5, 0.5],
  hexagon: [0.14, 0, 0.72, 1],
  star: [0.27, 0.36, 0.46, 0.4],
};
export const SHAPE_TEXT_PADDING = 8;

export function shapeTextArea(kind: ShapeKind, w: number, h: number, flipY = false): { x: number; y: number; w: number; h: number } {
  const [ax, top, aw, ah] = TEXT_AREA[kind];
  const ay = flipY ? 1 - top - ah : top;
  const pad = SHAPE_TEXT_PADDING;
  return { x: ax * w + pad, y: ay * h + pad, w: Math.max(8, aw * w - pad * 2), h: Math.max(0, ah * h - pad * 2) };
}

/** Smallest shape height whose text area can hold `textHeight`. */
export const shapeHeightForText = (kind: ShapeKind, textHeight: number): number =>
  (textHeight + SHAPE_TEXT_PADDING * 2) / TEXT_AREA[kind][3];
