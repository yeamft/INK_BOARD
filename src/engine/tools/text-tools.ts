import type { StickyElement, TextElement } from '@/types/document';
import { newElement } from '../commands/new-element';
import type { Vec } from '../geometry/vec';
import { fitText, LINE_HEIGHT } from '../text/layout';
import { Tool, type PointerInput } from './tool';

const STICKY_SIZE = 200;

/** Places an element on release and opens it for typing straight away. */
abstract class PlaceTool extends Tool {
  private armed = false;

  down(): void {
    this.armed = true;
  }

  move(): void {}

  up(p: PointerInput): void {
    if (!this.armed) return;
    this.armed = false;
    this.place(p.world, p);
  }

  cancel(): void {
    this.armed = false;
  }

  protected abstract place(at: Vec, p: PointerInput): void;

  protected insert(el: TextElement | StickyElement, label: string): void {
    this.engine.setTool('select');
    this.engine.begin(label);
    this.engine.add([el]);
    this.engine.startEditing(el.id);
  }
}

export class TextTool extends PlaceTool {
  cursor(): string {
    return 'text';
  }

  protected place(at: Vec): void {
    // Clicking existing text edits it instead of stacking a new box on top.
    const hit = this.engine.hit(at, 4);
    if (hit && 'text' in hit) {
      this.engine.setTool('select');
      return this.engine.startEditing(hit.id);
    }
    this.createAt(at);
  }

  createAt(at: Vec): void {
    const style = this.engine.styles.text;
    const el = fitText({
      ...newElement(this.engine.nextZ()), type: 'text', x: at.x, y: at.y - (style.fontSize * LINE_HEIGHT) / 2, w: 1, h: style.fontSize * LINE_HEIGHT,
      text: '', autoWidth: true, ...style, textColor: this.engine.inkAt(at, style.textColor),
    });
    this.insert(el, 'Add text');
  }
}

export class StickyTool extends PlaceTool {
  cursor(): string {
    return 'copy';
  }

  protected place(at: Vec): void {
    const corner = this.engine.snap({ x: at.x - STICKY_SIZE / 2, y: at.y - STICKY_SIZE / 2 });
    this.insert({
      ...newElement(this.engine.nextZ()), type: 'sticky', ...corner, w: STICKY_SIZE, h: STICKY_SIZE,
      text: '', ...this.engine.styles.sticky,
    }, 'Add sticky note');
  }
}
