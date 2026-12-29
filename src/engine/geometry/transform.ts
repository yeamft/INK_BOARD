import type { InkElement } from '@/types/document';
import { layoutText, textBoxHeight } from '../text/layout';
import { boxCenter, type Box } from './bounds';
import { bendThrough, curveMid, lineGeometry, worldCurve } from './line';
import { add, clamp, rotate, rotateAbout, sub, type Vec } from './vec';

export type HandleX = -1 | 0 | 1;
export interface Handle {
  readonly x: HandleX;
  readonly y: HandleX;
}

const MIN_SIZE = 4;

export interface BoxResize {
  readonly sx: number;
  readonly sy: number;
  readonly center: Vec;
}

/** Computes how dragging `handle` by a world-space `delta` rescales `box`. */
export function resizeBox(box: Box, handle: Handle, delta: Vec, opts: { lockAspect: boolean; fromCenter: boolean }): BoxResize {
  const local = rotate(delta, -box.rotation);
  const factor = opts.fromCenter ? 2 : 1;
  const w0 = Math.max(box.w, 1e-3);
  const h0 = Math.max(box.h, 1e-3);
  // A degenerate axis (a perfectly straight stroke) cannot be scaled.
  const flatX = box.w < 0.5;
  const flatY = box.h < 0.5;
  let sx = handle.x === 0 || flatX ? 1 : Math.max(Math.min(MIN_SIZE, w0), w0 + handle.x * local.x * factor) / w0;
  let sy = handle.y === 0 || flatY ? 1 : Math.max(Math.min(MIN_SIZE, h0), h0 + handle.y * local.y * factor) / h0;
  if (opts.lockAspect) {
    // Follow whichever axis the pointer has moved proportionally further along.
    const s = handle.x === 0 || flatX ? sy : handle.y === 0 || flatY ? sx : Math.abs(sx - 1) > Math.abs(sy - 1) ? sx : sy;
    sx = s;
    sy = s;
  }
  const shift = opts.fromCenter
    ? { x: 0, y: 0 }
    : { x: (handle.x * box.w * (sx - 1)) / 2, y: (handle.y * box.h * (sy - 1)) / 2 };
  return { sx, sy, center: add(boxCenter(box), rotate(shift, box.rotation)) };
}

/** Applies a box resize to one element of the selection. */
export function resizeElement(el: InkElement, from: Box, to: BoxResize, handle: Handle): InkElement {
  const { sx, sy } = to;
  const origin = boxCenter(from);
  const place = (p: Vec): Vec => {
    const local = rotate(sub(p, origin), -from.rotation);
    return add(to.center, rotate({ x: local.x * sx, y: local.y * sy }, from.rotation));
  };
  if (el.type === 'line') {
    const c = worldCurve(el);
    const a = place(c.a);
    const b = place(c.b);
    return { ...el, ...lineGeometry({ a, b, bend: bendThrough(a, b, place(curveMid(c))) }) };
  }
  const center = place(boxCenter(el));
  const at = (w: number, h: number): { x: number; y: number; w: number; h: number } =>
    ({ x: center.x - w / 2, y: center.y - h / 2, w, h });

  if (el.type === 'stroke') {
    const points = el.points.map((v, i) => (i % 3 === 0 ? v * sx : i % 3 === 1 ? v * sy : v));
    return { ...el, ...at(el.w * sx, el.h * sy), points, size: el.size * Math.sqrt(sx * sy) };
  }
  if (el.type === 'text') {
    if (handle.x !== 0 && handle.y === 0) {
      // Side handles reflow the text, keeping its top edge in place.
      const w = Math.max(el.w * sx, el.fontSize);
      const next = { ...el, w, autoWidth: false };
      const h = textBoxHeight(next, w);
      const c = add(center, rotate({ x: 0, y: (h - el.h) / 2 }, el.rotation));
      return { ...next, h, x: c.x - w / 2, y: c.y - h / 2 };
    }
    const fontSize = clamp(el.fontSize * sy, 4, 1000);
    const k = fontSize / el.fontSize;
    const next = { ...el, fontSize, w: el.w * k };
    const h = textBoxHeight(next, next.w);
    const w = el.autoWidth ? layoutText(next.text, next, Infinity).width : next.w;
    return { ...next, ...at(w, h) };
  }
  return { ...el, ...at(el.w * sx, el.h * sy) };
}

export function rotateElement(el: InkElement, origin: Vec, angle: number): InkElement {
  if (el.type === 'line') {
    const c = worldCurve(el);
    return { ...el, ...lineGeometry({ a: rotateAbout(c.a, origin, angle), b: rotateAbout(c.b, origin, angle), bend: c.bend }) };
  }
  const c = rotateAbout(boxCenter(el), origin, angle);
  return { ...el, x: c.x - el.w / 2, y: c.y - el.h / 2, rotation: normalizeAngle(el.rotation + angle) };
}

export const translateElement = <T extends InkElement>(el: T, dx: number, dy: number): T => ({ ...el, x: el.x + dx, y: el.y + dy });

export function normalizeAngle(angle: number): number {
  const a = angle % (Math.PI * 2);
  const wrapped = a > Math.PI ? a - Math.PI * 2 : a <= -Math.PI ? a + Math.PI * 2 : a;
  return Math.abs(wrapped) < 1e-9 ? 0 : wrapped;
}
