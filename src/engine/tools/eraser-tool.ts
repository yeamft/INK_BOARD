import type { InkElement } from '@/types/document';
import { dist, lerp, type Vec } from '../geometry/vec';
import { hitElement } from '../geometry/hit-test';
import { splitStroke } from '../ink/split-stroke';
import { ringCursor } from './cursors';
import { Tool, type PointerInput } from './tool';

/** Erases live inside one transaction, so a whole swipe is a single undo step. */
export class EraserTool extends Tool {
  private last: Vec | null = null;

  cursor(): string {
    return ringCursor(this.engine.styles.eraser.size, this.engine.themeName === 'dark');
  }

  down(p: PointerInput): void {
    this.engine.begin('Erase');
    this.last = p.world;
    this.erase(p.world);
  }

  move(p: PointerInput): void {
    if (!this.last) return;
    // Sweep between events so fast swipes leave no gaps.
    const step = Math.max(this.radius * 0.6, 1e-3);
    for (const s of p.samples) {
      const from: Vec = this.last;
      const n = Math.max(1, Math.ceil(dist(from, s.world) / step));
      for (let i = 1; i <= n; i++) this.erase(lerp(from, s.world, i / n));
      this.last = s.world;
    }
  }

  up(): void {
    this.last = null;
    this.engine.commit();
  }

  cancel(): void {
    this.last = null;
    this.engine.rollback();
  }

  /** The eraser keeps its on-screen size at every zoom level. */
  private get radius(): number {
    return this.engine.styles.eraser.size / 2 / this.engine.camera.zoom;
  }

  private erase(at: Vec): void {
    const r = this.radius;
    const { mode } = this.engine.styles.eraser;
    const updates: [string, InkElement | null][] = [];
    for (const el of this.engine.scene.query({ minX: at.x - r, minY: at.y - r, maxX: at.x + r, maxY: at.y + r })) {
      if (el.locked) continue;
      if (mode !== 'object' && el.type !== 'stroke') continue;
      if (!hitElement(el, at, r)) continue;
      if (mode === 'partial' && el.type === 'stroke') {
        const pieces = splitStroke(el, at, r);
        if (!pieces) continue;
        updates.push([el.id, null], ...pieces.map((piece) => [piece.id, piece] as [string, InkElement]));
      } else {
        updates.push([el.id, null]);
      }
    }
    this.engine.scene.apply(updates);
  }
}
