import type { InkElement, LineElement, ShapeElement, StrokeElement, TextElement } from '@/types/document';
import { lineGeometry } from '@/engine/geometry/line';
import { strokeGeometry } from '@/engine/ink/ink-input';

let n = 0;
const base = () => ({ id: `el-${++n}`, rotation: 0, opacity: 1, z: n, groups: [], locked: false, hidden: false });
const type = { font: 'sans', fontSize: 20, bold: false, italic: false, underline: false, strike: false, align: 'left', textColor: 'auto' } as const;

export const rect = (x: number, y: number, w: number, h: number, extra: Partial<ShapeElement> = {}): ShapeElement =>
  ({ ...base(), type: 'shape', shape: 'rectangle', x, y, w, h, stroke: 'auto', fill: 'none', strokeWidth: 2, dash: 'solid', text: '', flipY: false, ...type, ...extra });
export const stroke = (points: readonly (readonly [number, number])[], extra: Partial<StrokeElement> = {}): StrokeElement =>
  ({ ...base(), type: 'stroke', ...strokeGeometry(points.flatMap(([x, y]) => [x, y, 0.5])), brush: 'fountain', color: 'auto', size: 4, smoothing: 0.5, sensitivity: 0.5, taperStart: true, taperEnd: true, ...extra });
export const line = (ax: number, ay: number, bx: number, by: number, bend = 0): LineElement =>
  ({ ...base(), type: 'line', ...lineGeometry({ a: { x: ax, y: ay }, b: { x: bx, y: by }, bend }), color: 'auto', strokeWidth: 2, dash: 'solid', startHead: 'none', endHead: 'arrow' });
export const text = (content: string, extra: Partial<TextElement> = {}): TextElement =>
  ({ ...base(), type: 'text', x: 0, y: 0, w: 100, h: 27, text: content, autoWidth: true, ...type, ...extra });
export const ids = (els: readonly InkElement[]): string[] => els.map((el) => el.id);
