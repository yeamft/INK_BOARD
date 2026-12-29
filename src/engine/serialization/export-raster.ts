import type { InkElement } from '@/types/document';
import type { Bounds } from '../geometry/bounds';
import { intersects } from '../geometry/bounds';
import { paintBounds, visualBounds } from '../geometry/element-geometry';
import { drawElement } from '../renderer/draw-element';
import { THEMES, type ThemeName } from '../renderer/theme';

const PADDING = 32;
/** Limits every current browser can allocate. */
const MAX_SIDE = 16_384;
const MAX_AREA = 120_000_000;

/** What to export: elements, optionally cropped to an exact area. */
export interface ExportContent {
  readonly elements: readonly InkElement[];
  readonly area?: Bounds;
}

export interface ExportLook {
  readonly transparent: boolean;
  readonly theme: ThemeName;
}

export type ImageLookup = (assetId: string) => HTMLImageElement | null | undefined;

export interface RasterOptions extends ExportLook {
  readonly scale: number;
  readonly image?: ImageLookup;
}

export interface RasterPlan { readonly width: number; readonly height: number; readonly scale: number }

/** The exported world area: the crop if given, otherwise the content plus a margin. */
export function exportArea({ elements, area }: ExportContent): Bounds | null {
  if (area) return area;
  const b = visualBounds(elements);
  return b && { minX: b.minX - PADDING, minY: b.minY - PADDING, maxX: b.maxX + PADDING, maxY: b.maxY + PADDING };
}

/** The elements that can appear in the exported area. */
export const exportElements = ({ elements, area }: ExportContent): readonly InkElement[] =>
  area ? elements.filter((el) => intersects(paintBounds(el), area)) : elements;

/** Output size, reduced when the requested resolution exceeds canvas limits. */
export function planRaster(content: ExportContent, scale: number): RasterPlan | null {
  const b = exportArea(content);
  if (!b) return null;
  const w = b.maxX - b.minX;
  const h = b.maxY - b.minY;
  const s = Math.min(scale, MAX_SIDE / w, MAX_SIDE / h, Math.sqrt(MAX_AREA / (w * h)));
  return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)), scale: s };
}

export const paperColor = (theme: ThemeName): string => (theme === 'light' ? '#FFFFFF' : THEMES.dark.canvas);

export function renderToCanvas(content: ExportContent, options: RasterOptions): HTMLCanvasElement {
  const plan = planRaster(content, options.scale);
  const area = exportArea(content);
  if (!plan || !area) throw new Error('There is nothing to export yet.');
  const canvas = document.createElement('canvas');
  canvas.width = plan.width;
  canvas.height = plan.height;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  if (!options.transparent) {
    ctx.fillStyle = paperColor(options.theme);
    ctx.fillRect(0, 0, plan.width, plan.height);
  }
  const view = { k: plan.scale, ox: -area.minX * plan.scale, oy: -area.minY * plan.scale };
  for (const el of exportElements(content)) drawElement(ctx, el, view, { theme: THEMES[options.theme], editingId: null, image: options.image });
  return canvas;
}

export function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The browser could not create the image.'))), type, quality));
}
