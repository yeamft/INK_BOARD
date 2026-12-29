import { union } from '@/engine/geometry/bounds';
import { elementBounds } from '@/engine/geometry/element-geometry';
import type { StrokeElement } from '@/types/document';

export const MODEL = 'trocr-small-handwritten';

export interface LineImage { readonly data: Uint8ClampedArray; readonly width: number; readonly height: number }
export interface LineText { readonly text: string; /** 0–1 */ readonly confidence: number }
export type LineReader = (strokes: readonly StrokeElement[]) => Promise<LineText>;

export class ReaderMissingError extends Error {
  constructor() {
    super('The handwriting reader is not installed. Run `npm run handwriting-model`, then reload.');
  }
}

/** The model looks at 384 pixels square, so more detail than this is wasted. */
const LINE_HEIGHT = 96;
const MAX_WIDTH = 2000;
/** Measured on real handwriting: 3 to 7 % of the line's height reads best, and 13 % nearly doubles the mistakes. */
const PEN = 0.05;
const MARGIN = 0.05;

/** Black lines of one width on white paper, whatever pen was used. `lean` shifts the bottom sideways, in line heights. */
function lineImage(strokes: readonly StrokeElement[], lean: number): LineImage {
  const { minX, minY, maxX, maxY } = strokes.map(elementBounds).reduce(union);
  const h = Math.max(maxY - minY, 1);
  const pad = h * (MARGIN + PEN / 2);
  const w = maxX - minX + Math.abs(lean) * h + pad * 2;
  const scale = Math.min(LINE_HEIGHT / (h + pad * 2), MAX_WIDTH / w);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * scale);
  canvas.height = Math.ceil((h + pad * 2) * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.lineWidth = h * PEN;
  ctx.lineCap = ctx.lineJoin = 'round';
  const left = pad - minX + Math.max(0, -lean) * h;
  for (const s of strokes) {
    ctx.beginPath();
    for (let i = 0; i < s.points.length; i += 3) {
      const y = s.y + s.points[i + 1] - minY;
      const [px, py] = [s.x + s.points[i] + left + lean * y, y + pad];
      // Starting with a line to the same place makes single points visible.
      if (i === 0) ctx.moveTo(px, py);
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { data, width, height };
}

let worker: Worker | null = null;
let nextId = 1;
const waiting = new Map<number, { resolve(text: LineText): void; reject(error: Error): void }>();

async function start(): Promise<Worker> {
  // Unknown addresses answer with the app's own page, so the type tells whether the file exists.
  const probe = await fetch(`/models/${MODEL}/config.json`);
  if (!probe.ok || !probe.headers.get('content-type')?.includes('json')) throw new ReaderMissingError();
  if (worker) return worker;
  worker = new Worker(new URL('./reader.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }: MessageEvent<{ id: number; result?: LineText; error?: string }>) => {
    const job = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.result) job?.resolve(data.result);
    else job?.reject(new Error(data.error));
  };
  worker.onerror = () => {
    worker?.terminate();
    worker = null;
    for (const job of waiting.values()) job.reject(new Error('The handwriting reader stopped.'));
    waiting.clear();
  };
  return worker;
}

function send(target: Worker, line: LineImage): Promise<LineText> {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    waiting.set(id, { resolve, reject });
    target.postMessage({ id, line });
  });
}

let warmed: Promise<unknown> | null = null;
/** Gets everything ready, so that the first words do not have to wait for it. */
export function prepareReader(): Promise<unknown> {
  return (warmed ??= start().then((target) => send(target, { data: new Uint8ClampedArray(32 * 32 * 4).fill(255), width: 32, height: 32 })).catch((error: unknown) => {
    warmed = null;
    throw error;
  }));
}

/** Sure enough not to look again. */
const SURE = 0.9;

/** People slant their writing differently, so an unclear line is read again leaning the other way. */
async function readBothWays(strokes: readonly StrokeElement[]): Promise<LineText> {
  const target = worker ?? await start();
  const first = await send(target, lineImage(strokes, -0.2));
  if (first.confidence >= SURE) return first;
  const second = await send(target, lineImage(strokes, 0.2));
  return second.confidence > first.confidence ? second : first;
}

const REMEMBERED_LINES = 200;
const remembered = new Map<string, Promise<LineText>>();

/** Reads one line on this device, off the main thread. Lines that did not change are not read again. */
export const readLine: LineReader = (strokes) => {
  const key = strokes.map((s) => s.id).sort().join();
  const known = remembered.get(key);
  if (known) return known;
  const reading = readBothWays(strokes);
  remembered.set(key, reading);
  reading.catch(() => remembered.delete(key));
  if (remembered.size > REMEMBERED_LINES) remembered.delete(remembered.keys().next().value!);
  return reading;
};
