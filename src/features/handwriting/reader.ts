import { expand } from '@/engine/geometry/bounds';
import { visualBounds } from '@/engine/geometry/element-geometry';
import { renderToCanvas } from '@/engine/serialization/export-raster';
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

/** Black ink on white paper, whatever its colors were. */
function lineImage(strokes: readonly StrokeElement[]): LineImage {
  const bounds = visualBounds(strokes)!;
  const h = bounds.maxY - bounds.minY;
  const area = expand(bounds, h * 0.2);
  const elements = strokes.map((s) => ({ ...s, color: '#000000', opacity: 1 }));
  const scale = Math.min(LINE_HEIGHT / (area.maxY - area.minY), MAX_WIDTH / (area.maxX - area.minX));
  const canvas = renderToCanvas({ elements, area }, { transparent: false, theme: 'light', scale });
  const { data, width, height } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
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

/** Reads one line on this device, off the main thread. The first call loads the model. */
export const readLine: LineReader = async (strokes) => {
  const target = worker ?? await start();
  const line = lineImage(strokes);
  return new Promise((resolve, reject) => {
    const id = nextId++;
    waiting.set(id, { resolve, reject });
    target.postMessage({ id, line });
  });
};
