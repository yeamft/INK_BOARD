import { newElement } from '@/engine/commands/new-element';
import { expand, intersects, type Bounds } from '@/engine/geometry/bounds';
import { elementBounds, visualBounds } from '@/engine/geometry/element-geometry';
import { fitText, layoutText } from '@/engine/text/layout';
import type { FontId, StrokeElement, TextElement } from '@/types/document';
import type { Block } from './structure';

const PREFIX: Record<Block['kind'], string> = { heading: '', paragraph: '', bullet: '• ', numbered: '', todo: '☐ ', done: '☑ ' };
const HEADING_SCALE = 1.35;
/** Scripts that may break between any two characters. */
const BREAKS_ANYWHERE = /[\u2E80-\u9FFF\uF900-\uFAFF]/;
const MIN_FONT = 4;
const MAX_FONT = 400;

/** How far apart strokes may be and still belong to the same note. */
export function noteGap(strokes: readonly StrokeElement[]): number {
  const heights = strokes.map((s) => Math.max(s.h, s.size)).sort((a, b) => a - b);
  return heights[Math.floor(heights.length / 2)] * 2.5;
}

export const isNear = (a: Bounds, b: Bounds, gap: number): boolean => intersects(expand(a, gap), b);

/** Splits strokes into notes written in different places. */
export function splitNotes(strokes: readonly StrokeElement[]): StrokeElement[][] {
  if (strokes.length === 0) return [];
  const gap = noteGap(strokes);
  let notes: StrokeElement[][] = [];
  for (const stroke of strokes) {
    const near = (note: readonly StrokeElement[]): boolean => note.some((s) => isNear(elementBounds(s), elementBounds(stroke), gap));
    notes = [...notes.filter((n) => !near(n)), [...notes.filter(near).flat(), stroke]];
  }
  return notes;
}

/** Headings stand alone; everything between them is one text element. */
function sections(blocks: readonly Block[]): { heading: boolean; text: string }[] {
  const out: { heading: boolean; text: string }[] = [];
  for (const block of blocks) {
    if (block.text.trim() === '') continue;
    const heading = block.kind === 'heading';
    const text = PREFIX[block.kind] + block.text.trim();
    const last = out.at(-1);
    if (last && !heading && !last.heading) last.text += `\n${text}`;
    else out.push({ heading, text });
  }
  return out;
}

/** Text elements that take the place, size and color of the ink they replace. */
export function textFromInk(strokes: readonly StrokeElement[], blocks: readonly Block[], font: FontId, z: number): TextElement[] {
  const area = visualBounds(strokes);
  const parts = sections(blocks);
  if (!area || parts.length === 0) return [];
  const [width, height] = [area.maxX - area.minX, area.maxY - area.minY];
  const spec = (heading: boolean, base: number) => ({ font, bold: heading, italic: false, fontSize: base * (heading ? HEADING_SCALE : 1) });
  const fits = (base: number): boolean => {
    const total = parts.reduce((sum, p) => sum + layoutText(p.text, spec(p.heading, base), width).height, 0);
    return total <= height && parts.every((p) => p.text.split(/\s+/)
      .every((word) => BREAKS_ANYWHERE.test(word) || layoutText(word, spec(p.heading, base), Infinity).width <= width));
  };
  // The largest type that still fits where the ink was.
  let [lo, hi] = [MIN_FONT, MAX_FONT / HEADING_SCALE];
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  let y = area.minY;
  return parts.map((part, i) => {
    const { bold, italic, fontSize } = spec(part.heading, lo);
    const natural = layoutText(part.text, { font, bold, italic, fontSize }, Infinity);
    const autoWidth = natural.width <= width;
    const el = fitText({
      ...newElement(z + i), type: 'text', x: area.minX, y, w: autoWidth ? natural.width : width, h: natural.height, text: part.text, autoWidth,
      font, fontSize, bold, italic, underline: false, strike: false, align: 'left', textColor: strokes[0].color, opacity: 1,
    });
    y += el.h;
    return el;
  });
}
