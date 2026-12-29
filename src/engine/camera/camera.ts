import type { CameraState } from '@/types/document';
import type { Bounds } from '../geometry/bounds';
import { clamp, type Vec } from '../geometry/vec';

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 32;

export interface Viewport { readonly width: number; readonly height: number }

/** Maps between world space (document units) and screen space (CSS pixels). */
export class Camera {
  private state: CameraState = { x: 0, y: 0, zoom: 1 };
  viewport: Viewport = { width: 1, height: 1 };

  constructor(private readonly onChange: () => void) {}

  get x(): number { return this.state.x; }
  get y(): number { return this.state.y; }
  get zoom(): number { return this.state.zoom; }
  get current(): CameraState { return this.state; }

  set(next: CameraState): void {
    this.state = { x: next.x, y: next.y, zoom: clamp(next.zoom, MIN_ZOOM, MAX_ZOOM) };
    this.onChange();
  }

  toWorld(p: Vec): Vec {
    return { x: this.state.x + p.x / this.state.zoom, y: this.state.y + p.y / this.state.zoom };
  }

  toScreen(p: Vec): Vec {
    return { x: (p.x - this.state.x) * this.state.zoom, y: (p.y - this.state.y) * this.state.zoom };
  }

  visible(): Bounds {
    const { x, y, zoom } = this.state;
    return { minX: x, minY: y, maxX: x + this.viewport.width / zoom, maxY: y + this.viewport.height / zoom };
  }

  center(): Vec {
    return this.toWorld({ x: this.viewport.width / 2, y: this.viewport.height / 2 });
  }

  panBy(dx: number, dy: number): void {
    const { x, y, zoom } = this.state;
    this.set({ x: x - dx / zoom, y: y - dy / zoom, zoom });
  }

  /** State at `zoom` with the world point under `anchor` held still. */
  zoomedAt(anchor: Vec, zoom: number): CameraState {
    const z = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
    const w = this.toWorld(anchor);
    return { x: w.x - anchor.x / z, y: w.y - anchor.y / z, zoom: z };
  }

  zoomAt(anchor: Vec, zoom: number): void {
    this.set(this.zoomedAt(anchor, zoom));
  }

  fitting(b: Bounds, padding: number, maxZoom: number): CameraState {
    const { width, height } = this.viewport;
    const pad = Math.min(padding, width * 0.15, height * 0.15);
    const zoom = clamp(
      Math.min((width - pad * 2) / Math.max(1, b.maxX - b.minX), (height - pad * 2) / Math.max(1, b.maxY - b.minY), maxZoom),
      MIN_ZOOM, MAX_ZOOM,
    );
    return { x: (b.minX + b.maxX) / 2 - width / 2 / zoom, y: (b.minY + b.maxY) / 2 - height / 2 / zoom, zoom };
  }
}
