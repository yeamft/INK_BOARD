import type { StrokeElement } from '@/types/document';
import type { InkStyle } from '@/types/tools';
import { createId } from '@/utils/id';
import { newElement } from '../commands/new-element';
import type { Engine } from '../engine';
import { InkInput, strokeGeometry } from '../ink/ink-input';
import { resolveColor, THEMES } from '../renderer/theme';
import { dotCursor } from './cursors';
import { Tool, type PointerInput } from './tool';

/** Pen and highlighter. States: idle → drawing (`ink` set) → idle. */
export class DrawTool extends Tool {
  private ink: InkInput | null = null;
  private id = '';
  private color = '';

  constructor(engine: Engine, private readonly slot: 'pen' | 'highlighter') {
    super(engine);
  }

  private get style(): InkStyle {
    return this.engine.styles[this.slot];
  }

  cursor(): string {
    const theme = THEMES[this.engine.themeName];
    return dotCursor(this.style.size * this.engine.camera.zoom, resolveColor(this.style.color, theme), theme.canvas);
  }

  down(p: PointerInput): void {
    this.ink = new InkInput(this.style, this.engine.camera.zoom);
    this.id = createId();
    this.color = this.engine.inkAt(p.world, this.style.color);
    this.extend(p);
  }

  move(p: PointerInput): void {
    this.extend(p);
  }

  up(p: PointerInput): void {
    if (!this.ink) return;
    // Pressure on release is meaningless, so only the position is used.
    this.ink.finish();
    void p;
    const el = this.build(this.ink, false);
    this.ink = null;
    this.engine.begin(this.slot === 'pen' ? 'Draw' : 'Highlight');
    this.engine.add([el]);
    this.engine.commit();
    this.engine.setLive(null);
    if (this.slot === 'pen') this.engine.events.emit('drawn', el);
  }

  cancel(): void {
    this.ink = null;
    this.engine.setLive(null);
  }

  private extend(p: PointerInput): void {
    if (!this.ink) return;
    for (const s of p.samples) this.ink.add({ ...s.world, pressure: s.pressure, tilt: s.tilt, time: s.time });
    this.engine.setLive(this.build(this.ink, true));
  }

  private build(ink: InkInput, live: boolean): StrokeElement {
    const { brush, size, opacity, smoothing, sensitivity } = this.style;
    return {
      ...newElement(this.engine.nextZ()), id: this.id, type: 'stroke', ...strokeGeometry(ink.snapshot(live)), opacity,
      brush, color: this.color, size, smoothing, sensitivity, taperStart: true, taperEnd: true,
    };
  }
}
