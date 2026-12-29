import type { Bounds } from '@/engine/geometry/bounds';
import { union } from '@/engine/geometry/bounds';
import { elementBounds } from '@/engine/geometry/element-geometry';
import type { StrokeElement } from '@/types/document';
import type { LineReader } from './reader';

export type BlockKind = 'heading' | 'paragraph' | 'bullet' | 'numbered' | 'todo' | 'done';
export interface Block { readonly kind: BlockKind; readonly text: string }

/** Drawings read as nonsense with low confidence; real writing scores 0.75 and up. */
const MIN_CONFIDENCE = 0.7;

export interface Line {
  readonly strokes: readonly StrokeElement[];
  readonly marker: 'bullet' | 'todo' | 'done' | null;
  readonly underlined: boolean;
  /** A dot low at the start, as in "2." */
  readonly numbered: boolean;
  readonly bounds: Bounds;
}

const height = (b: Bounds): number => b.maxY - b.minY;
const width = (b: Bounds): number => b.maxX - b.minX;
const middle = (b: Bounds): number => (b.minY + b.maxY) / 2;
const around = (strokes: readonly StrokeElement[]): Bounds => strokes.map(elementBounds).reduce(union);
const median = (values: readonly number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** Sorts strokes into lines and finds what surrounds the words: underlines, bullets and boxes. */
export function splitLines(strokes: readonly StrokeElement[]): Line[] {
  const typical = median(strokes.map((s) => s.h).filter((h, _, all) => h >= Math.max(...all) * 0.25));
  const isSmall = (s: StrokeElement): boolean => s.h < typical * 0.35;
  const rows: { strokes: StrokeElement[]; bounds: Bounds; underlined: boolean }[] = [];
  for (const stroke of strokes.filter((s) => !isSmall(s)).sort((a, b) => b.h - a.h)) {
    const b = elementBounds(stroke);
    const overlap = (row: Bounds): number => (Math.min(row.maxY, b.maxY) - Math.max(row.minY, b.minY)) / Math.min(height(row), height(b));
    const row = rows.filter((r) => overlap(r.bounds) > 0.4).sort((p, q) => overlap(q.bounds) - overlap(p.bounds))[0];
    if (row) {
      row.strokes.push(stroke);
      row.bounds = union(row.bounds, b);
    } else rows.push({ strokes: [stroke], bounds: b, underlined: false });
  }
  // Dots, dashes and underlines are too flat to form a line; they join the nearest one.
  const bodies = rows.map((r) => r.bounds);
  for (const stroke of strokes.filter(isSmall)) {
    const b = elementBounds(stroke);
    const distance = (row: Bounds): number => Math.max(0, row.minY - middle(b), middle(b) - row.maxY);
    const above = bodies.findIndex((row) => width(b) > width(row) * 0.6 && width(b) > height(row) && middle(b) > row.minY + height(row) * 0.7
      && middle(b) < row.maxY + height(row) * 0.6 && b.minX < row.maxX && b.maxX > row.minX);
    if (above >= 0) rows[above].underlined = true;
    else rows[bodies.indexOf(bodies.reduce((p, q) => (distance(q) < distance(p) ? q : p)))].strokes.push(stroke);
  }
  return rows.sort((a, b) => middle(a.bounds) - middle(b.bounds)).map((row) => {
    const { marker, words } = findMarker(row.strokes, height(row.bounds));
    const bounds = around(words);
    const h = height(bounds);
    const numbered = words.some((s) => isSmall(s) && s.w < h * 0.35 && s.x > bounds.minX && s.x < bounds.minX + h * 1.5 && middle(elementBounds(s)) > bounds.minY + h * 0.55);
    return { strokes: words, marker, underlined: row.underlined, numbered, bounds };
  });
}

function findMarker(strokes: readonly StrokeElement[], h: number): { marker: Line['marker']; words: readonly StrokeElement[] } {
  const [first, ...rest] = [...strokes].sort((a, b) => a.x - b.x);
  const plain = { marker: null, words: strokes };
  if (rest.length === 0) return plain;
  if (isBox(first, h)) {
    const b = elementBounds(first);
    const ticks = rest.filter((s) => s.x + s.w / 2 < b.maxX + h * 0.1);
    const words = rest.filter((s) => !ticks.includes(s));
    return words.length > 0 ? { marker: ticks.length > 0 ? 'done' : 'todo', words } : plain;
  }
  const gap = Math.min(...rest.map((s) => s.x)) - (first.x + first.w);
  const all = around(rest);
  const y = middle(elementBounds(first));
  const isBullet = first.h < h * 0.35 && first.w < h * 1.2 && gap > h * 0.12 && y > all.minY + height(all) * 0.2 && y < all.maxY;
  return isBullet ? { marker: 'bullet', words: rest } : plain;
}

/** A closed, squarish stroke that fills its corners, which an "O" does not. */
function isBox(s: StrokeElement, h: number): boolean {
  if (Math.min(s.w, s.h) < h * 0.3 || Math.max(s.w, s.h) > Math.min(s.w, s.h) * 1.6) return false;
  const p = s.points;
  const n = p.length / 3;
  if (Math.hypot(p[0] - p[(n - 1) * 3], p[1] - p[(n - 1) * 3 + 1]) > Math.max(s.w, s.h) * 0.35) return false;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const [a, b] = [i * 3, ((i + 1) % n) * 3];
    area += (p[a] * p[b + 1] - p[b] * p[a + 1]) / 2;
  }
  return Math.abs(area) > s.w * s.h * 0.86;
}

/** The model was trained on sentences: it spaces punctuation and likes to end with a full stop. */
function tidy(text: string, line: Line): string {
  const clean = text.replace(/\s+([.,;:!?)])/g, '$1').replace(/\s+/g, ' ').trim();
  const h = height(line.bounds);
  const hasFinalDot = line.strokes.some((s) => s.h < h * 0.35 && s.w < h * 0.35 && s.x + s.w > line.bounds.maxX - h * 0.3 && middle(elementBounds(s)) > line.bounds.minY + h * 0.5);
  return clean.endsWith('.') && !hasFinalDot ? clean.slice(0, -1) : clean;
}

/** Reads a note and works out its structure. `null` means it is not, or not clearly, writing. */
export async function readNote(strokes: readonly StrokeElement[], read: LineReader): Promise<Block[] | null> {
  const lines = splitLines(strokes);
  const texts: string[] = [];
  for (const line of lines) {
    const { text, confidence } = await read(line.strokes);
    if (confidence < MIN_CONFIDENCE) return null;
    texts.push(tidy(text, line));
  }
  // A lone circle reads as a perfectly good "0", and a single letter is usually the start of a word or drawing.
  if (texts.some((t) => t === '') || !/\p{L}|\d{2}/u.test(texts.join(' ')) || texts.join('').length < 2) return null;

  const kinds = lines.map((line, i): BlockKind => {
    if (line.marker) return line.marker;
    return /^\d{1,2}[.)]\s*\S/.test(texts[i]) || (line.numbered && /^\d{1,2}\s+\S/.test(texts[i])) ? 'numbered' : 'paragraph';
  });
  const isItem = (i: number): boolean => i < kinds.length && kinds[i] !== 'paragraph';
  const others = lines.slice(1).map((l) => height(l.bounds));
  const widest = Math.max(...lines.map((l) => width(l.bounds)));
  const blocks: { kind: BlockKind; text: string }[] = [];
  let wrapped = false;
  lines.forEach((line, i) => {
    const text = kinds[i] === 'numbered' ? texts[i].replace(/^(\d{1,2})([.)]?)\s*/, (_, n: string, mark: string) => `${n}${mark || '.'} `) : texts[i];
    const heading = kinds[i] === 'paragraph' && (line.underlined || (i === 0 && others.length > 0 && (isItem(1) || height(line.bounds) > median(others) * 1.6)));
    if (heading) blocks.push({ kind: 'heading', text });
    else if (kinds[i] === 'paragraph' && wrapped) blocks.at(-1)!.text += ` ${text}`;
    else blocks.push({ kind: kinds[i], text });
    // A line that runs to the edge continues on the next one.
    wrapped = !heading && kinds[i] === 'paragraph' && width(line.bounds) > widest * 0.75;
  });
  return blocks;
}
