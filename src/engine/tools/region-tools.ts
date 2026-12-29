import type { FrameElement, InkElement } from '@/types/document';
import { frameZ } from '../commands/frames';
import { newElement } from '../commands/new-element';
import type { Bounds } from '../geometry/bounds';
import { elementOutline } from '../geometry/element-geometry';
import { pointInPolygon } from '../geometry/hit-test';
import type { Vec } from '../geometry/vec';
import { Tool, type PointerInput } from './tool';

const between = (a: Vec, b: Vec): Bounds => ({ minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) });

export class FrameTool extends Tool {
  private origin: Vec | null = null;
  private draft: FrameElement | null = null;

  cursor(): string {
    return 'crosshair';
  }

  down(p: PointerInput): void {
    this.origin = this.engine.snap(p.world);
  }

  move(p: PointerInput): void {
    if (!this.origin) return;
    const b = between(this.origin, this.engine.snap(p.world));
    if (!this.draft && Math.max(b.maxX - b.minX, b.maxY - b.minY) * this.engine.camera.zoom < 6) return;
    this.draft = { ...this.build(b), fill: 'none', id: this.draft?.id ?? 'draft' };
    this.engine.setLive(this.draft);
  }

  up(): void {
    const { origin, draft, engine } = this;
    this.cancel();
    if (!origin) return;
    const el = this.build(draft
      ? { minX: draft.x, minY: draft.y, maxX: draft.x + draft.w, maxY: draft.y + draft.h }
      : { minX: origin.x - 480, minY: origin.y - 270, maxX: origin.x + 480, maxY: origin.y + 270 });
    engine.begin('Add frame');
    engine.add([el]);
    engine.setSelection([el.id]);
    engine.commit();
    engine.setTool('select');
  }

  cancel(): void {
    this.origin = null;
    this.draft = null;
    this.engine.setLive(null);
  }

  private build(b: Bounds): FrameElement {
    const count = this.engine.scene.all().filter((el) => el.type === 'frame').length;
    return {
      ...newElement(frameZ(this.engine.scene, b, this.engine.nextZ())), type: 'frame', name: `Frame ${count + 1}`, fill: 'auto',
      x: b.minX, y: b.minY, w: Math.max(8, b.maxX - b.minX), h: Math.max(8, b.maxY - b.minY),
    };
  }
}

/** Share of an element's outline that a loop encloses. */
export function enclosedShare(el: InkElement, loop: readonly Vec[]): number {
  const { points } = elementOutline(el);
  return points.filter((p) => pointInPolygon(p, loop)).length / points.length;
}

/** Freehand selection: picks what is mostly inside the loop. */
export class LassoTool extends Tool {
  path: Vec[] = [];
  private keep: ReadonlySet<string> = new Set();

  cursor(): string {
    return 'crosshair';
  }

  down(p: PointerInput): void {
    this.keep = p.shift ? new Set(this.engine.selection) : new Set();
    if (!p.shift) this.engine.setSelection([]);
    this.path = [p.world];
  }

  move(p: PointerInput): void {
    this.path.push(...p.samples.map((s) => s.world));
    this.engine.renderer?.schedule();
  }

  up(): void {
    const { path, engine } = this;
    this.path = [];
    if (path.length > 2) {
      const b = path.reduce<Bounds>((r, p) => ({ minX: Math.min(r.minX, p.x), minY: Math.min(r.minY, p.y), maxX: Math.max(r.maxX, p.x), maxY: Math.max(r.maxY, p.y) }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
      const hits = engine.scene.query(b).filter((el) => !el.locked && enclosedShare(el, path) >= 0.5).map((el) => el.id);
      if (hits.length > 0) engine.setTool('select');
      engine.selectWithGroups([...this.keep, ...hits]);
    }
    engine.changed();
  }

  cancel(): void {
    this.path = [];
    this.engine.changed();
  }
}

/** Picks an area for export and reports it through the engine's `region` event. */
export class RegionTool extends Tool {
  region: Bounds | null = null;
  private origin: Vec | null = null;

  cursor(): string {
    return 'crosshair';
  }

  down(p: PointerInput): void {
    this.origin = p.world;
  }

  move(p: PointerInput): void {
    if (this.origin) this.region = between(this.origin, p.world);
    this.engine.renderer?.schedule();
  }

  up(): void {
    const { region, engine } = this;
    this.cancel();
    if (!region || Math.min(region.maxX - region.minX, region.maxY - region.minY) * engine.camera.zoom < 4) return;
    engine.setTool('select');
    engine.events.emit('region', region);
  }

  cancel(): void {
    this.origin = null;
    this.region = null;
    this.engine.changed();
  }
}
