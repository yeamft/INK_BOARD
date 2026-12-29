import type { ShapeElement } from '@/types/document';
import { newElement } from '../commands/new-element';
import type { Vec } from '../geometry/vec';
import { Tool, type PointerInput } from './tool';

const DEFAULT_W = 160;
const DEFAULT_H = 120;

export class ShapeTool extends Tool {
  private origin: Vec | null = null;
  private draft: ShapeElement | null = null;

  cursor(): string {
    return 'crosshair';
  }

  down(p: PointerInput): void {
    this.origin = this.engine.snap(p.world);
  }

  move(p: PointerInput): void {
    if (!this.origin) return;
    const to = this.engine.snap(p.world);
    let w = to.x - this.origin.x;
    let h = to.y - this.origin.y;
    if (p.shift) {
      const side = Math.max(Math.abs(w), Math.abs(h));
      w = side * (w < 0 ? -1 : 1);
      h = side * (h < 0 ? -1 : 1);
    }
    if (!this.draft && Math.hypot(w, h) * this.engine.camera.zoom < 4) return;
    const x = p.alt ? this.origin.x - Math.abs(w) : Math.min(this.origin.x, this.origin.x + w);
    const y = p.alt ? this.origin.y - Math.abs(h) : Math.min(this.origin.y, this.origin.y + h);
    const k = p.alt ? 2 : 1;
    this.draft = this.build(x, y, Math.max(1, Math.abs(w) * k), Math.max(1, Math.abs(h) * k));
    this.engine.setLive(this.draft);
  }

  up(): void {
    if (!this.origin) return;
    // A plain click drops a default-sized shape.
    const el = this.draft ?? this.build(this.origin.x - DEFAULT_W / 2, this.origin.y - DEFAULT_H / 2, DEFAULT_W, DEFAULT_H);
    this.cancel();
    this.engine.begin('Add shape');
    this.engine.add([el]);
    this.engine.setSelection([el.id]);
    this.engine.commit();
    this.engine.setTool('select');
  }

  cancel(): void {
    this.origin = null;
    this.draft = null;
    this.engine.setLive(null);
  }

  private build(x: number, y: number, w: number, h: number): ShapeElement {
    const { shape, text } = this.engine.styles;
    return {
      ...newElement(this.engine.nextZ()), ...(this.draft && { id: this.draft.id }), type: 'shape', x, y, w, h, flipY: false,
      shape: shape.kind, stroke: this.engine.inkAt({ x, y }, shape.stroke), fill: shape.fill, strokeWidth: shape.strokeWidth, dash: shape.dash,
      text: '', ...text, fontSize: 18, align: 'center', textColor: this.engine.inkAt({ x, y }, 'auto'),
    };
  }
}
