import type { StrokeElement } from '@/types/document';
import type { InkStyle } from '@/types/tools';
import { clamp } from '../geometry/vec';

export interface InkSample {
  /** World coordinates. */
  readonly x: number;
  readonly y: number;
  /** Hardware pressure, or null when the device has none. */
  readonly pressure: number | null;
  /** Degrees from vertical, 0 when unknown. */
  readonly tilt: number;
  readonly time: number;
}

/** Spacing of recorded points, in screen pixels. */
const STEP = 2;
const MAX_LAG = 24;

/**
 * Turns raw pointer samples into evenly spaced, stabilised stroke points.
 *
 * Input is resampled at a fixed on-screen distance before filtering, so the feel
 * is identical at 60 Hz and 1000 Hz and at every zoom level. The results are
 * baked into the stroke, which keeps later edits (splitting, resizing) from
 * changing its shape.
 */
export class InkInput {
  private readonly points: number[] = [];
  private readonly step: number;
  private readonly follow: number;
  private last: InkSample | null = null;
  private x = 0;
  private y = 0;
  private pressure = 0.5;

  constructor(private readonly style: InkStyle, private readonly zoom: number) {
    this.step = STEP / zoom;
    const lag = style.stabilization ** 2 * MAX_LAG;
    this.follow = STEP / (STEP + lag);
  }

  get isEmpty(): boolean {
    return this.points.length === 0;
  }

  add(sample: InkSample): void {
    const prev = this.last;
    if (!prev) {
      this.last = sample;
      this.x = sample.x;
      this.y = sample.y;
      this.pressure = sample.pressure === null ? 0.5 : this.shape(sample);
      this.push();
      return;
    }
    const d = Math.hypot(sample.x - prev.x, sample.y - prev.y);
    if (d < this.step * 0.4) return;
    const target = sample.pressure === null
      ? velocityPressure((d * this.zoom) / Math.max(1, sample.time - prev.time))
      : this.shape(sample);
    const steps = Math.max(1, Math.round(d / this.step));
    // Simulated pressure drifts slowly; real pressure is only de-noised.
    const ease = sample.pressure === null ? 0.12 : 0.45;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      this.x += (prev.x + (sample.x - prev.x) * t - this.x) * this.follow;
      this.y += (prev.y + (sample.y - prev.y) * t - this.y) * this.follow;
      this.pressure += (target - this.pressure) * ease;
      this.push();
    }
    this.last = sample;
  }

  /** Lets the filtered tip catch up with where the pointer was lifted. */
  finish(): void {
    if (!this.last || this.points.length === 3) return;
    for (let i = 0; i < 60 && Math.hypot(this.last.x - this.x, this.last.y - this.y) > this.step * 0.3; i++) {
      this.x += (this.last.x - this.x) * Math.max(this.follow, 0.2);
      this.y += (this.last.y - this.y) * Math.max(this.follow, 0.2);
      this.push();
    }
  }

  /** Points in world space; `live` appends the raw pointer so ink stays attached to the tip. */
  snapshot(live: boolean): number[] {
    const out = this.points.slice();
    const l = this.last;
    if (live && l && this.points.length > 3 && Math.hypot(l.x - this.x, l.y - this.y) > this.step * 0.3) {
      out.push(l.x, l.y, this.pressure);
    }
    return out;
  }

  private shape(s: InkSample): number {
    const curved = clamp(s.pressure ?? 0.5, 0, 1) ** (2 ** this.style.pressureCurve);
    // Leaning a pencil lays its side on the paper.
    return this.style.brush === 'pencil' ? clamp(curved + Math.max(0, s.tilt - 30) / 90, 0, 1) : curved;
  }

  private push(): void {
    this.points.push(this.x, this.y, Math.round(this.pressure * 1000) / 1000);
  }
}

/** Slow strokes pool ink, fast ones thin out. `speed` is in px/ms. */
const velocityPressure = (speed: number): number => clamp(0.78 - speed * 0.22, 0.28, 0.78);

export type StrokeGeometry = Pick<StrokeElement, 'x' | 'y' | 'w' | 'h' | 'points'>;

/** Rebases world-space points onto their bounding box. */
export function strokeGeometry(world: readonly number[]): StrokeGeometry {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < world.length; i += 3) {
    minX = Math.min(minX, world[i]);
    maxX = Math.max(maxX, world[i]);
    minY = Math.min(minY, world[i + 1]);
    maxY = Math.max(maxY, world[i + 1]);
  }
  const round = (v: number): number => Math.round(v * 1000) / 1000;
  const points = world.map((v, i) => (i % 3 === 0 ? round(v - minX) : i % 3 === 1 ? round(v - minY) : v));
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY, points };
}
