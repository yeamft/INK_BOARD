import type { Dash, FrameElement, Head, ImageElement, InkElement, LineElement, ShapeElement, StickyElement, StrokeElement } from '@/types/document';
import { traceShape } from '../geometry/shapes';
import { curveControl, worldCurve } from '../geometry/line';
import type { Vec } from '../geometry/vec';
import { BRUSH_SPECS } from '../ink/brushes';
import { strokeCentreline, strokePath } from '../ink/stroke-path';
import { cssFont, placedText, type TextBearing } from '../text/layout';
import { contrastInk, resolveColor, type CanvasTheme, type ThemeName } from './theme';
import type { View } from './view';

export type Ctx = CanvasRenderingContext2D;

export interface DrawOptions {
  readonly theme: CanvasTheme;
  /** Element whose text is currently shown by the DOM editor instead. */
  readonly editingId: string | null;
  /** Looks up a picture: `null` if missing, `undefined` while loading. */
  readonly image?: (assetId: string) => HTMLImageElement | null | undefined;
}

/** Text smaller than this many device pixels is drawn as bars. */
const GREEK_BELOW = 3.5;

const grains = new Map<string, CanvasPattern | null>();
function grain(ctx: Ctx, color: string): CanvasPattern | string {
  let pattern = grains.get(color);
  if (pattern === undefined) {
    const size = 96;
    const tile = document.createElement('canvas');
    tile.width = tile.height = size;
    const t = tile.getContext('2d')!;
    t.fillStyle = color;
    t.fillRect(0, 0, size, size);
    const image = t.getImageData(0, 0, size, size);
    // Deterministic noise keeps exports identical to the screen.
    let seed = 7;
    for (let i = 3; i < image.data.length; i += 4) {
      seed = (seed * 16807) % 2147483647;
      image.data[i] = 95 + Math.round(160 * Math.sqrt(seed / 2147483647));
    }
    t.putImageData(image, 0, 0);
    pattern = ctx.createPattern(tile, 'repeat');
    // Half-unit grain reads as paper tooth at 100 %.
    pattern?.setTransform(new DOMMatrix().scale(0.5));
    grains.set(color, pattern);
  }
  return pattern ?? color;
}

function setLocal(ctx: Ctx, el: InkElement, v: View): void {
  if (el.rotation === 0) {
    ctx.setTransform(v.k, 0, 0, v.k, v.ox + el.x * v.k, v.oy + el.y * v.k);
    return;
  }
  const c = Math.cos(el.rotation) * v.k;
  const s = Math.sin(el.rotation) * v.k;
  const cx = el.x + el.w / 2;
  const cy = el.y + el.h / 2;
  ctx.setTransform(c, s, -s, c, v.ox + cx * v.k - (c * el.w - s * el.h) / 2, v.oy + cy * v.k - (s * el.w + c * el.h) / 2);
}

export const dashPattern = (dash: Dash, width: number): number[] =>
  dash === 'dashed' ? [width * 3.5, width * 3] : dash === 'dotted' ? [0.01, width * 2.4] : [];

export const highlightBlend = (theme: ThemeName): 'multiply' | 'screen' => (theme === 'light' ? 'multiply' : 'screen');

function drawStroke(ctx: Ctx, el: StrokeElement, k: number, theme: CanvasTheme): void {
  const color = resolveColor(el.color, theme);
  if (el.brush === 'highlighter') {
    // Never lets the wash cover ink: it darkens paper, or glows on a dark canvas.
    ctx.globalCompositeOperation = highlightBlend(theme.name);
    if (theme.name === 'dark') ctx.globalAlpha *= 0.6;
  }
  if (el.size * k < 1.6 && el.points.length > 3) {
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(el.size * 0.75, 0.6 / k);
    ctx.stroke(strokeCentreline(el));
  } else {
    ctx.fillStyle = BRUSH_SPECS[el.brush].grain ? grain(ctx, color) : color;
    ctx.fill(strokePath(el));
  }
  ctx.globalCompositeOperation = 'source-over';
}

function drawText(ctx: Ctx, el: TextBearing, k: number, color: string): void {
  if (el.text === '') return;
  const placed = placedText(el);
  const { spec, box, lines, lineHeight, baseline } = placed;
  const align = el.align;
  ctx.fillStyle = color;
  const startX = (width: number): number => box.x + (align === 'left' ? 0 : align === 'right' ? box.w - width : (box.w - width) / 2);
  if (spec.fontSize * k < GREEK_BELOW) {
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha = alpha * 0.35;
    lines.forEach((line, i) => line.text && ctx.fillRect(startX(line.width), box.y + (i + 0.3) * lineHeight, line.width, lineHeight * 0.4));
    ctx.globalAlpha = alpha;
    return;
  }
  ctx.font = cssFont(spec);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  const thickness = Math.max(spec.fontSize * 0.06, 0.5);
  lines.forEach((line, i) => {
    if (line.text === '') return;
    const x = startX(line.width);
    const y = box.y + i * lineHeight + baseline;
    ctx.fillText(line.text, x, y);
    if ('underline' in el && el.underline) ctx.fillRect(x, y + spec.fontSize * 0.12, line.width, thickness);
    if ('strike' in el && el.strike) ctx.fillRect(x, y - spec.fontSize * 0.3, line.width, thickness);
  });
}

export const shapeTextColor = (el: ShapeElement, theme: CanvasTheme): string =>
  el.textColor === 'auto' && el.fill !== 'none' ? contrastInk(resolveColor(el.fill, theme)) : resolveColor(el.textColor, theme);

function drawShape(ctx: Ctx, el: ShapeElement, k: number, o: DrawOptions): void {
  ctx.beginPath();
  traceShape(ctx, el.shape, el.w, el.h, el.flipY);
  if (el.fill !== 'none') {
    ctx.fillStyle = resolveColor(el.fill, o.theme);
    ctx.fill();
  }
  if (el.stroke !== 'none' && el.strokeWidth > 0) {
    ctx.strokeStyle = resolveColor(el.stroke, o.theme);
    ctx.lineWidth = el.strokeWidth;
    ctx.setLineDash(dashPattern(el.dash, el.strokeWidth));
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (o.editingId !== el.id) drawText(ctx, el, k, shapeTextColor(el, o.theme));
}

/** Size and wing points of an arrowhead whose line arrives from `from`. */
export function arrowHead(tip: Vec, from: Vec, width: number): { size: number; a: Vec; b: Vec } {
  const angle = Math.atan2(tip.y - from.y, tip.x - from.x);
  const size = 7 + width * 2.6;
  const wing = (offset: number): Vec => ({ x: tip.x - Math.cos(angle + offset) * size, y: tip.y - Math.sin(angle + offset) * size });
  return { size, a: wing(0.48), b: wing(-0.48) };
}

function drawHead(ctx: Ctx, head: Head, tip: Vec, from: Vec, width: number): void {
  if (head === 'none') return;
  const { size, a, b } = arrowHead(tip, from, width);
  ctx.beginPath();
  if (head === 'dot') {
    ctx.arc(tip.x, tip.y, size * 0.36, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(tip.x, tip.y);
  ctx.lineTo(b.x, b.y);
  if (head === 'triangle') {
    ctx.closePath();
    ctx.fill();
  }
  ctx.stroke();
}

function drawLine(ctx: Ctx, el: LineElement, theme: CanvasTheme): void {
  const world = worldCurve(el);
  const curve = { a: { x: el.start[0], y: el.start[1] }, b: { x: el.end[0], y: el.end[1] }, bend: world.bend };
  const q = curveControl(curve);
  const color = resolveColor(el.color, theme);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = el.strokeWidth;
  ctx.setLineDash(dashPattern(el.dash, el.strokeWidth));
  ctx.beginPath();
  ctx.moveTo(curve.a.x, curve.a.y);
  ctx.quadraticCurveTo(q.x, q.y, curve.b.x, curve.b.y);
  ctx.stroke();
  ctx.setLineDash([]);
  const straight = Math.abs(el.bend) < 1e-6;
  drawHead(ctx, el.startHead, curve.a, straight ? curve.b : q, el.strokeWidth);
  drawHead(ctx, el.endHead, curve.b, straight ? curve.a : q, el.strokeWidth);
}

function drawSticky(ctx: Ctx, el: StickyElement, k: number, o: DrawOptions): void {
  if (el.w * k > 40) {
    // Stacked translucent layers read as a soft shadow at a fraction of shadowBlur's cost.
    ctx.fillStyle = 'rgba(24,24,27,0.03)';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.roundRect(i - 3, i + 1, el.w + 6 - i * 2, el.h + 7 - i * 2, 7 - i);
      ctx.fill();
    }
  }
  ctx.fillStyle = resolveColor(el.color, o.theme);
  ctx.beginPath();
  ctx.roundRect(0, 0, el.w, el.h, 3);
  ctx.fill();
  if (o.editingId !== el.id) drawText(ctx, el, k, contrastInk(resolveColor(el.color, o.theme)));
}

function drawImageElement(ctx: Ctx, el: ImageElement, k: number, o: DrawOptions): void {
  const image = o.image?.(el.assetId);
  if (image) {
    // Mirror about the element's own centre.
    ctx.transform(el.flipX ? -1 : 1, 0, 0, el.flipY ? -1 : 1, el.flipX ? el.w : 0, el.flipY ? el.h : 0);
    ctx.drawImage(image, 0, 0, el.w, el.h);
    return;
  }
  ctx.fillStyle = o.theme.grid;
  ctx.globalAlpha *= 0.4;
  ctx.fillRect(0, 0, el.w, el.h);
  if (image === null && Math.min(el.w, el.h) * k > 40) {
    ctx.globalAlpha = 1;
    ctx.fillStyle = o.theme.ink;
    ctx.font = `${12 / k}px sans-serif`;
    ctx.fillText('Image unavailable', 8 / k, 20 / k, el.w - 16 / k);
  }
}

function drawFrame(ctx: Ctx, el: FrameElement, k: number, theme: CanvasTheme): void {
  if (el.fill !== 'none') {
    ctx.fillStyle = el.fill === 'auto' ? theme.paper : el.fill;
    ctx.fillRect(0, 0, el.w, el.h);
  }
  ctx.strokeStyle = theme.grid;
  ctx.lineWidth = Math.min(1.25 / k, 2);
  ctx.strokeRect(0, 0, el.w, el.h);
}

export function drawElement(ctx: Ctx, el: InkElement, view: View, o: DrawOptions): void {
  setLocal(ctx, el, view);
  ctx.globalAlpha = el.opacity;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  switch (el.type) {
    case 'stroke': return drawStroke(ctx, el, view.k, o.theme);
    case 'shape': return drawShape(ctx, el, view.k, o);
    case 'line': return drawLine(ctx, el, o.theme);
    case 'sticky': return drawSticky(ctx, el, view.k, o);
    case 'image': return drawImageElement(ctx, el, view.k, o);
    case 'frame': return drawFrame(ctx, el, view.k, o.theme);
    case 'text':
      if (o.editingId !== el.id) drawText(ctx, el, view.k, resolveColor(el.textColor, o.theme));
  }
}
