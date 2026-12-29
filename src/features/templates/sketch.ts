import { newElement } from '@/engine/commands/new-element';
import { lineGeometry } from '@/engine/geometry/line';
import { strokeGeometry } from '@/engine/ink/ink-input';
import { fitText } from '@/engine/text/layout';
import type { Align, Color, Dash, FontId, Head, InkElement, ShapeKind } from '@/types/document';

const PLAIN = { bold: false, italic: false, underline: false, strike: false } as const;

export interface BoxOptions {
  shape?: ShapeKind; fill?: Color; stroke?: Color; width?: number; dash?: Dash;
  size?: number; bold?: boolean; color?: Color; align?: Align; font?: FontId; locked?: boolean;
}
export interface TextOptions { size?: number; bold?: boolean; color?: Color; font?: FontId; w?: number; align?: Align }
export interface LineOptions { bend?: number; head?: Head; startHead?: Head; color?: Color; width?: number; dash?: Dash; locked?: boolean }

/** Small vocabulary for composing templates out of ordinary, editable elements. */
export class Sketch {
  readonly elements: InkElement[] = [];

  private base() {
    return newElement(this.elements.length + 1);
  }

  box(x: number, y: number, w: number, h: number, text = '', o: BoxOptions = {}): this {
    this.elements.push({
      ...this.base(), type: 'shape', shape: o.shape ?? 'rounded', x, y, w, h, flipY: false, locked: o.locked ?? false,
      stroke: o.stroke ?? 'auto', fill: o.fill ?? 'none', strokeWidth: o.width ?? 2, dash: o.dash ?? 'solid',
      text, ...PLAIN, bold: o.bold ?? false, font: o.font ?? 'sans', fontSize: o.size ?? 16, align: o.align ?? 'center', textColor: o.color ?? 'auto',
    });
    return this;
  }

  text(x: number, y: number, text: string, o: TextOptions = {}): this {
    this.elements.push(fitText({
      ...this.base(), type: 'text', x, y, w: o.w ?? 1, h: 1, text, autoWidth: o.w === undefined,
      ...PLAIN, bold: o.bold ?? false, font: o.font ?? 'sans', fontSize: o.size ?? 16, align: o.align ?? 'left', textColor: o.color ?? 'auto',
    }));
    return this;
  }

  title(x: number, y: number, text: string, hint?: string): this {
    this.text(x, y, text, { size: 36, bold: true });
    return hint ? this.text(x, y + 52, hint, { size: 16, color: '#71717A' }) : this;
  }

  note(x: number, y: number, text: string, color: Color = '#FDE68A', size = 140): this {
    this.elements.push({ ...this.base(), type: 'sticky', x, y, w: size, h: size, color, text, font: 'sans', align: 'center' });
    return this;
  }

  line(ax: number, ay: number, bx: number, by: number, o: LineOptions = {}): this {
    this.elements.push({
      ...this.base(), type: 'line', ...lineGeometry({ a: { x: ax, y: ay }, b: { x: bx, y: by }, bend: o.bend ?? 0 }), locked: o.locked ?? false,
      color: o.color ?? 'auto', strokeWidth: o.width ?? 2, dash: o.dash ?? 'solid', startHead: o.startHead ?? 'none', endHead: o.head ?? 'none',
    });
    return this;
  }

  arrow(ax: number, ay: number, bx: number, by: number, o: LineOptions = {}): this {
    return this.line(ax, ay, bx, by, { head: 'arrow', ...o });
  }

  ink(points: readonly (readonly [number, number])[], color: Color = 'auto', size = 4): this {
    this.elements.push({
      ...this.base(), type: 'stroke', ...strokeGeometry(points.flatMap(([x, y]) => [x, y, 0.5])),
      brush: 'fountain', color, size, smoothing: 0.5, sensitivity: 0.5, taperStart: true, taperEnd: true,
    });
    return this;
  }

  frame(x: number, y: number, w: number, h: number, name: string, fill: Color = 'auto'): this {
    this.elements.push({ ...this.base(), type: 'frame', name, fill, x, y, w, h });
    return this;
  }
}
