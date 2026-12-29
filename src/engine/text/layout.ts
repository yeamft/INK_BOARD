import type { FontId, InkElement, ShapeElement, StickyElement, TextElement } from '@/types/document';
import { shapeTextArea } from '../geometry/shapes';

/**
 * Ethiopic fallbacks are listed explicitly so Amharic looks consistent across
 * systems. They come last: they also contain a space, which must not win over
 * the main font's (it would break monospace columns).
 */
const ETHIOPIC = "'Noto Sans Ethiopic', Kefa, Ebrima, Nyala";
export const FONT_STACKS: Record<FontId, string> = {
  sans: `'Inter Variable', Inter, system-ui, sans-serif, ${ETHIOPIC}`,
  serif: `Charter, 'Iowan Old Style', Georgia, 'Noto Serif', serif, 'Noto Serif Ethiopic', ${ETHIOPIC}`,
  mono: `ui-monospace, 'JetBrains Mono', Menlo, Consolas, monospace, ${ETHIOPIC}`,
  hand: `'Caveat Variable', Caveat, cursive, ${ETHIOPIC}`,
};
export const LINE_HEIGHT = 1.35;
export const STICKY_PADDING = 16;
const STICKY_MAX_FONT = 28;
const STICKY_MIN_FONT = 7;

export interface FontSpec {
  readonly font: FontId;
  readonly fontSize: number;
  readonly bold?: boolean;
  readonly italic?: boolean;
}

export interface TextLayout {
  readonly lines: readonly { readonly text: string; readonly width: number }[];
  readonly width: number;
  readonly height: number;
  readonly lineHeight: number;
  /** Distance from the top of a line box to its baseline, matching CSS. */
  readonly baseline: number;
}

export const cssFont = (s: FontSpec): string =>
  `${s.italic ? 'italic ' : ''}${s.bold ? 700 : 400} ${s.fontSize}px ${FONT_STACKS[s.font]}`;

let measurer: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null;
function measureContext(): NonNullable<typeof measurer> {
  if (!measurer) {
    const canvas = typeof OffscreenCanvas === 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(1, 1);
    measurer = canvas.getContext('2d') as NonNullable<typeof measurer>;
  }
  return measurer;
}

// Break after whitespace, and around characters that may wrap anywhere (CJK).
const TOKEN = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]|[^\s\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]+|\s/gu;
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

function wrapParagraph(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  if (maxWidth === Infinity || measure(text) <= maxWidth) return [text];
  const lines: string[] = [];
  let line = '';
  for (const [token] of text.matchAll(TOKEN)) {
    // Trailing whitespace hangs past the edge, exactly like `pre-wrap`.
    if (/^\s$/.test(token) || measure(line + token) <= maxWidth) {
      line += token;
      continue;
    }
    if (line) lines.push(line);
    line = token;
    if (measure(token) <= maxWidth) continue;
    line = '';
    for (const { segment } of graphemes.segment(token)) {
      if (line && measure(line + segment) > maxWidth) {
        lines.push(line);
        line = '';
      }
      line += segment;
    }
  }
  lines.push(line);
  return lines;
}

export function layoutText(text: string, spec: FontSpec, maxWidth: number): TextLayout {
  const ctx = measureContext();
  ctx.font = cssFont(spec);
  const measure = (s: string): number => ctx.measureText(s).width;
  const lines = text.split('\n').flatMap((p) => wrapParagraph(p, maxWidth, measure))
    .map((line) => ({ text: line, width: measure(line.trimEnd()) }));
  const lineHeight = spec.fontSize * LINE_HEIGHT;
  const m = ctx.measureText('Hg');
  // Browsers round font metrics when building CSS line boxes; do the same so text
  // does not shift between the DOM editor and the canvas.
  const ascent = Math.round(m.fontBoundingBoxAscent ?? spec.fontSize * 0.93);
  const descent = Math.round(m.fontBoundingBoxDescent ?? spec.fontSize * 0.24);
  // Auto-sized text also counts trailing spaces, so the caret never leaves the box.
  const width = Math.max(1, ...(maxWidth === Infinity ? lines.map((l) => measure(l.text)) : lines.map((l) => l.width)));
  return { lines, width: Math.ceil(width * 100) / 100, height: lines.length * lineHeight, lineHeight, baseline: (lineHeight - ascent - descent) / 2 + ascent };
}

export const textBoxHeight = (el: TextElement, w: number): number =>
  layoutText(el.text, el, el.autoWidth ? Infinity : w).height;

/** Re-measures a text element after its content or typography changed. */
export function fitText(el: TextElement): TextElement {
  const layout = layoutText(el.text, el, el.autoWidth ? Infinity : el.w);
  const w = el.autoWidth ? layout.width : el.w;
  if (w === el.w && layout.height === el.h) return el;
  // Keep the anchor implied by the alignment and the top edge fixed, even when rotated.
  const anchor = el.align === 'center' ? 0 : el.align === 'right' ? -1 : 1;
  const dx = (anchor * (w - el.w)) / 2;
  const dy = (layout.height - el.h) / 2;
  const cos = Math.cos(el.rotation);
  const sin = Math.sin(el.rotation);
  const cx = el.x + el.w / 2 + dx * cos - dy * sin;
  const cy = el.y + el.h / 2 + dx * sin + dy * cos;
  return { ...el, w, h: layout.height, x: cx - w / 2, y: cy - layout.height / 2 };
}

export type TextBearing = TextElement | ShapeElement | StickyElement;

export interface PlacedText extends TextLayout {
  readonly spec: FontSpec;
  /** Text box in element-local coordinates. */
  readonly box: { readonly x: number; readonly y: number; readonly w: number };
}

function place(el: TextBearing): PlacedText {
  if (el.type === 'text') {
    return { ...layoutText(el.text, el, el.autoWidth ? Infinity : el.w), spec: el, box: { x: 0, y: 0, w: el.w } };
  }
  if (el.type === 'shape') {
    const area = shapeTextArea(el.shape, el.w, el.h, el.flipY);
    const layout = layoutText(el.text, el, area.w);
    return { ...layout, spec: el, box: { x: area.x, y: area.y + (area.h - layout.height) / 2, w: area.w } };
  }
  const pad = Math.min(STICKY_PADDING, el.w * 0.1);
  const w = el.w - pad * 2;
  const h = el.h - pad * 2;
  // Text scales with the note, then shrinks until it fits.
  const cap = STICKY_MAX_FONT * Math.max(0.5, Math.min(el.w, el.h) / 200);
  let lo = Math.min(STICKY_MIN_FONT, cap);
  let hi = cap;
  let spec: FontSpec = { font: el.font, fontSize: hi };
  let layout = layoutText(el.text, spec, w);
  if (layout.height > h) {
    for (let i = 0; i < 7; i++) {
      const mid = (lo + hi) / 2;
      if (layoutText(el.text, { font: el.font, fontSize: mid }, w).height <= h) lo = mid;
      else hi = mid;
    }
    spec = { font: el.font, fontSize: lo };
    layout = layoutText(el.text, spec, w);
  }
  return { ...layout, spec, box: { x: pad, y: pad + Math.max(0, (h - layout.height) / 2), w } };
}

let cache = new WeakMap<InkElement, PlacedText>();

export function placedText(el: TextBearing): PlacedText {
  let placed = cache.get(el);
  if (!placed) cache.set(el, (placed = place(el)));
  return placed;
}

/** Moving an element creates a new object; keep its layout when nothing textual changed. */
export function carryTextLayout(from: InkElement, to: InkElement): void {
  const placed = cache.get(from);
  if (!placed || from.w !== to.w || from.h !== to.h || !('text' in from) || !('text' in to)) return;
  if (from.text !== to.text || from.font !== to.font) return;
  if ('fontSize' in from && 'fontSize' in to && (from.fontSize !== to.fontSize || from.bold !== to.bold || from.italic !== to.italic)) return;
  if (from.type === 'text' && to.type === 'text' && from.autoWidth !== to.autoWidth) return;
  if (from.type === 'shape' && to.type === 'shape' && (from.shape !== to.shape || from.flipY !== to.flipY)) return;
  cache.set(to, placed);
}

/** Call when web fonts finish loading. */
export function resetTextLayouts(): void {
  cache = new WeakMap();
}
