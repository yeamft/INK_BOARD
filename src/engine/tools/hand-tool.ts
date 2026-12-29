import type { Vec } from '../geometry/vec';
import { Tool, type PointerInput } from './tool';

export class HandTool extends Tool {
  private last: Vec | null = null;

  cursor(): string {
    return this.last ? 'grabbing' : 'grab';
  }

  down(p: PointerInput): void {
    this.last = p.screen;
    this.engine.refreshCursor();
  }

  move(p: PointerInput): void {
    if (!this.last) return;
    this.engine.camera.panBy(p.screen.x - this.last.x, p.screen.y - this.last.y);
    this.last = p.screen;
  }

  up(): void {
    this.cancel();
  }

  cancel(): void {
    this.last = null;
    this.engine.refreshCursor();
  }
}
