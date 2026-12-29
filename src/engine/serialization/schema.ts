import { z } from 'zod';
import { upgradeElement } from '../commands/new-element';
import {
  ALIGNS, BACKGROUNDS, BRUSHES, DASHES, FONTS, HEADS, SCHEMA_VERSION, SHAPES,
  type Background, type BoardSnapshot, type InkElement,
} from '@/types/document';

const num = z.number().finite();
const size = num.min(0);
const unit = num.min(0).max(1);
const color = z.union([z.string().regex(/^#[0-9a-fA-F]{6}$/), z.literal('auto')]);
const paint = z.union([color, z.literal('none')]);
const base = {
  id: z.string().regex(/^[\w-]{1,64}$/), x: num, y: num, w: size, h: size, rotation: num, opacity: unit, z: num, groups: z.array(z.string()),
  locked: z.boolean(), hidden: z.boolean(),
};
const text = {
  text: z.string(), font: z.enum(FONTS), fontSize: num.positive(), bold: z.boolean(), italic: z.boolean(),
  underline: z.boolean(), strike: z.boolean(), align: z.enum(ALIGNS), textColor: color,
};
const point = z.tuple([num, num]);

export const elementSchema = z.discriminatedUnion('type', [
  z.object({
    ...base, type: z.literal('stroke'), brush: z.enum(BRUSHES), color, size: num.positive(), smoothing: unit, sensitivity: unit,
    taperStart: z.boolean(), taperEnd: z.boolean(),
    points: z.array(num).min(3).refine((p) => p.length % 3 === 0, 'points must be x, y, pressure triples'),
  }),
  z.object({ ...base, ...text, type: z.literal('shape'), shape: z.enum(SHAPES), stroke: paint, fill: paint, strokeWidth: size, dash: z.enum(DASHES), flipY: z.boolean() }),
  z.object({
    ...base, type: z.literal('line'), start: point, end: point, bend: num, color, strokeWidth: size, dash: z.enum(DASHES),
    startHead: z.enum(HEADS), endHead: z.enum(HEADS),
  }),
  z.object({ ...base, ...text, type: z.literal('text'), autoWidth: z.boolean() }),
  z.object({ ...base, type: z.literal('sticky'), color, text: z.string(), font: z.enum(FONTS), align: z.enum(ALIGNS) }),
  z.object({ ...base, type: z.literal('image'), assetId: z.string().max(80), name: z.string().max(300), flipX: z.boolean(), flipY: z.boolean() }),
  z.object({ ...base, type: z.literal('frame'), name: z.string().max(300), fill: paint }),
]);

const fileSchema = z.object({
  format: z.literal('inkflow'),
  schemaVersion: z.number().int(),
  name: z.string().max(200),
  background: z.enum(BACKGROUNDS),
  elements: z.array(elementSchema),
  /** Pictures as data URLs, keyed by asset id. */
  assets: z.record(z.string(), z.string().regex(/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]*$/)).default({}),
});

export interface BoardFile {
  readonly name: string;
  readonly background: Background;
  readonly elements: readonly InkElement[];
  readonly assets?: Readonly<Record<string, string>>;
}

export class BoardFileError extends Error {}

type RawFile = Record<string, unknown>;

/** `MIGRATIONS[n]` upgrades a version n document to n + 1. */
const MIGRATIONS: Record<number, (doc: RawFile) => RawFile> = {
  // Version 2 added locking, visibility, flipping, images and frames.
  1: (doc) => ({ ...doc, elements: Array.isArray(doc.elements) ? (doc.elements as InkElement[]).map(upgradeElement) : doc.elements }),
};

export function serializeBoard(board: BoardFile): string {
  return JSON.stringify({ format: 'inkflow', schemaVersion: SCHEMA_VERSION, name: board.name, background: board.background, elements: board.elements, assets: board.assets ?? {} });
}

export function parseBoard(json: string): BoardFile {
  let doc: RawFile;
  try {
    doc = JSON.parse(json) as RawFile;
  } catch {
    throw new BoardFileError('This file is not valid JSON.');
  }
  if (doc === null || typeof doc !== 'object' || doc.format !== 'inkflow') throw new BoardFileError('This file is not an InkFlow board.');
  let version = Number(doc.schemaVersion);
  if (version > SCHEMA_VERSION) throw new BoardFileError('This board was saved by a newer version of InkFlow.');
  for (; version < SCHEMA_VERSION && MIGRATIONS[version]; version++) doc = MIGRATIONS[version](doc);
  const result = fileSchema.safeParse(doc);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new BoardFileError(`This board file is damaged (${issue.path.join('.')}: ${issue.message}).`);
  }
  const { name, background, elements, assets } = result.data;
  return { name, background, elements, assets };
}

/** Clipboard payloads reuse the board format, so pasting validates like importing. */
export const serializeElements = (elements: BoardSnapshot['elements']): string =>
  serializeBoard({ name: '', background: 'dots', elements });

export function parseElements(text: string): readonly InkElement[] | null {
  if (!text.startsWith('{"format":"inkflow"')) return null;
  try {
    return parseBoard(text).elements;
  } catch {
    return null;
  }
}
