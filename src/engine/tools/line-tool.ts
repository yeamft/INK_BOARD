import type { LineElement } from '@/types/document';
import { newElement } from '../commands/new-element';
import type { Engine } from '../engine';
import { lineGeometry } from '../geometry/line';
import type { Vec } from '../geometry/vec';
import { Tool, type PointerInput } from './tool';

const ANGLE_STEP = Math.PI / 12;

/** Projects `p` onto the nearest 15° ray from `origin`. */
export function snapAngle(origin: Vec, p: Vec): Vec {
  const angle = Math.round(Math.atan2(p.y - origin.y, p.x - origin.x) / ANGLE_STEP) * ANGLE_STEP;
  const d = (p.x - origin.x) * Math.cos(angle) + (p.y - origin.y) * Math.sin(angle);
  return { x: origin.x + Math.cos(angle) * d, y: origin.y + Math.sin(angle) * d };
}

export class LineTool extends Tool {
  private origin: Vec | null = null;
  private draft: LineElement | null = null;

  constructor(engine: Engine, private readonly arrow: boolean) {
    super(engine);
  }

  cursor(): string {
    return 'crosshair';
  }

  down(p: PointerInput): void {
    this.origin = this.engine.snap(p.world);
  }

  move(p: PointerInput): void {
    if (!this.origin) return;
    const to = p.shift ? snapAngle(this.origin, p.world) : this.engine.snap(p.world);
    if (!this.draft && Math.hypot(to.x - this.origin.x, to.y - this.origin.y) * this.engine.camera.zoom < 4) return;
    const { color, strokeWidth, dash, startHead, endHead } = this.engine.styles.line;
    this.draft = {
      ...newElement(this.engine.nextZ()), ...(this.draft && { id: this.draft.id }), type: 'line', ...lineGeometry({ a: this.origin, b: to, bend: 0 }),
      color: this.engine.inkAt(this.origin, color), strokeWidth, dash,
      startHead: this.arrow ? startHead : 'none', endHead: this.arrow ? endHead : 'none',
    };
    this.engine.setLive(this.draft);
  }

  up(): void {
    const el = this.draft;
    this.cancel();
    if (!el) return;
    this.engine.begin(this.arrow ? 'Add arrow' : 'Add line');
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
}
