import type { Head, InkElement, LineElement, ShapeElement } from '@/types/document';
import { cornerRadius, shapePolygon } from '../geometry/shapes';
import { curveControl } from '../geometry/line';
import type { Vec } from '../geometry/vec';
import { strokePathData } from '../ink/stroke-path';
import { arrowHead, dashPattern, shapeTextColor } from '../renderer/draw-element';
import { contrastInk, resolveColor, THEMES, type CanvasTheme } from '../renderer/theme';
import { FONT_STACKS, placedText, type TextBearing } from '../text/layout';
import { exportArea, exportElements, paperColor, type ExportContent, type ExportLook } from './export-raster';

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
// Control characters are not allowed in XML at all.
const escape = (s: string): string => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[&<>"']/g, (c) => ENTITIES[c]);
const n = (v: number): string => String(Math.round(v * 1000) / 1000);
const attrs = (a: Record<string, string | number | undefined>): string =>
  Object.entries(a).map(([k, v]) => (v === undefined ? '' : ` ${k}="${typeof v === 'number' ? n(v) : escape(v)}"`)).join('');
const tag = (name: string, a: Record<string, string | number | undefined>, body = ''): string =>
  body ? `<${name}${attrs(a)}>${body}</${name}>` : `<${name}${attrs(a)}/>`;

function text(el: TextBearing, color: string): string {
  if (!el.text) return '';
  const p = placedText(el);
  const anchor = el.align === 'center' ? 'middle' : el.align === 'right' ? 'end' : 'start';
  const x = p.box.x + (el.align === 'center' ? p.box.w / 2 : el.align === 'right' ? p.box.w : 0);
  const decoration = 'underline' in el ? [el.underline && 'underline', el.strike && 'line-through'].filter(Boolean).join(' ') : '';
  const lines = p.lines.map((line, i) => tag('tspan', { x, y: p.box.y + i * p.lineHeight + p.baseline }, escape(line.text.trimEnd()) || ' ')).join('');
  return tag('text', {
    'font-family': FONT_STACKS[p.spec.font], 'font-size': p.spec.fontSize, 'font-weight': p.spec.bold ? 700 : 400,
    'font-style': p.spec.italic ? 'italic' : undefined, 'text-decoration': decoration || undefined, 'text-anchor': anchor, fill: color, 'xml:space': 'preserve',
  }, lines);
}

const outline = (color: string, width: number, dash: ShapeElement['dash']): Record<string, string | number | undefined> => ({
  stroke: color, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
  'stroke-dasharray': dash === 'solid' ? undefined : dashPattern(dash, width).join(' '),
});

function shape(el: ShapeElement, theme: CanvasTheme): string {
  const style = {
    fill: el.fill === 'none' ? 'none' : resolveColor(el.fill, theme),
    ...(el.stroke === 'none' || el.strokeWidth === 0 ? {} : outline(resolveColor(el.stroke, theme), el.strokeWidth, el.dash)),
  };
  const { w, h } = el;
  const body = el.shape === 'ellipse' ? tag('ellipse', { cx: w / 2, cy: h / 2, rx: w / 2, ry: h / 2, ...style })
    : el.shape === 'rectangle' || el.shape === 'rounded' ? tag('rect', { width: w, height: h, rx: cornerRadius(el.shape, w, h), ...style })
    : tag('polygon', { points: shapePolygon(el.shape, w, h, el.flipY).map((p) => `${n(p.x)},${n(p.y)}`).join(' '), ...style });
  return body + text(el, shapeTextColor(el, theme));
}

function head(kind: Head, tip: Vec, from: Vec, color: string, width: number): string {
  if (kind === 'none') return '';
  const { size, a, b } = arrowHead(tip, from, width);
  if (kind === 'dot') return tag('circle', { cx: tip.x, cy: tip.y, r: size * 0.36, fill: color });
  const d = `M${n(a.x)} ${n(a.y)}L${n(tip.x)} ${n(tip.y)}L${n(b.x)} ${n(b.y)}${kind === 'triangle' ? 'Z' : ''}`;
  return tag('path', { d, fill: kind === 'triangle' ? color : 'none', ...outline(color, width, 'solid') });
}

function line(el: LineElement, theme: CanvasTheme): string {
  const color = resolveColor(el.color, theme);
  const [a, b] = [{ x: el.start[0], y: el.start[1] }, { x: el.end[0], y: el.end[1] }];
  const q = curveControl({ a, b, bend: el.bend });
  const straight = Math.abs(el.bend) < 1e-6;
  return tag('path', { d: `M${n(a.x)} ${n(a.y)}Q${n(q.x)} ${n(q.y)} ${n(b.x)} ${n(b.y)}`, fill: 'none', ...outline(color, el.strokeWidth, el.dash) })
    + head(el.startHead, a, straight ? b : q, color, el.strokeWidth) + head(el.endHead, b, straight ? a : q, color, el.strokeWidth);
}

function body(el: InkElement, theme: CanvasTheme, images: ReadonlyMap<string, string>): string {
  switch (el.type) {
    case 'stroke': return tag('path', { d: strokePathData(el), fill: resolveColor(el.color, theme) });
    case 'shape': return shape(el, theme);
    case 'line': return line(el, theme);
    case 'text': return text(el, resolveColor(el.textColor, theme));
    case 'sticky': return tag('rect', { width: el.w, height: el.h, rx: 3, fill: resolveColor(el.color, theme) }) + text(el, contrastInk(resolveColor(el.color, theme)));
    case 'frame': return tag('rect', { width: el.w, height: el.h, fill: el.fill === 'auto' ? theme.paper : el.fill, stroke: theme.grid });
    case 'image': {
      const href = images.get(el.assetId);
      const flip = el.flipX || el.flipY ? `matrix(${el.flipX ? -1 : 1} 0 0 ${el.flipY ? -1 : 1} ${el.flipX ? n(el.w) : 0} ${el.flipY ? n(el.h) : 0})` : undefined;
      return href ? tag('image', { href, width: el.w, height: el.h, preserveAspectRatio: 'none', transform: flip }) : '';
    }
  }
}

/** Vector export. `images` maps asset ids to data URLs so the file stands alone. */
export function exportSvg(content: ExportContent, look: ExportLook, images: ReadonlyMap<string, string> = new Map()): string {
  const area = exportArea(content);
  if (!area) throw new Error('There is nothing to export yet.');
  const theme = THEMES[look.theme];
  const [w, h] = [area.maxX - area.minX, area.maxY - area.minY];
  const items = exportElements(content).map((el) => {
    const highlight = el.type === 'stroke' && el.brush === 'highlighter';
    return tag('g', {
      transform: `translate(${n(el.x)} ${n(el.y)})${el.rotation ? ` rotate(${n((el.rotation * 180) / Math.PI)} ${n(el.w / 2)} ${n(el.h / 2)})` : ''}`,
      opacity: el.opacity * (highlight && look.theme === 'dark' ? 0.6 : 1) === 1 ? undefined : el.opacity * (highlight && look.theme === 'dark' ? 0.6 : 1),
      style: highlight ? `mix-blend-mode:${look.theme === 'light' ? 'multiply' : 'screen'}` : undefined,
    }, body(el, theme, images));
  });
  const paper = look.transparent ? '' : tag('rect', { x: area.minX, y: area.minY, width: w, height: h, fill: paperColor(look.theme) });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${n(w)}" height="${n(h)}" viewBox="${[area.minX, area.minY, w, h].map(n).join(' ')}">${paper}${items.join('')}</svg>`;
}
