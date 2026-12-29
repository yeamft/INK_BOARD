import type { Engine } from '../engine';
import type { Vec } from '../geometry/vec';

export interface PointerSample {
  /** CSS pixels relative to the canvas. */
  readonly screen: Vec;
  readonly world: Vec;
  readonly pressure: number | null;
  readonly tilt: number;
  readonly time: number;
}

export interface PointerInput extends PointerSample {
  readonly pointerType: string;
  readonly shift: boolean;
  readonly alt: boolean;
  readonly mod: boolean;
  /** 1 for a single press, 2 for a double press, … */
  readonly clicks: number;
  /** High-frequency samples since the previous event, oldest first. */
  readonly samples: readonly PointerSample[];
}

/** Finger input needs more forgiving targets than a mouse or pen. */
export const hitRadius = (p: PointerInput): number => (p.pointerType === 'touch' ? 14 : 6);

/**
 * One tool is a small state machine: `down` enters a gesture, `up` completes it
 * and `cancel` must restore the state from before `down`.
 */
export abstract class Tool {
  constructor(protected readonly engine: Engine) {}
  abstract cursor(): string;
  abstract down(p: PointerInput): void;
  abstract move(p: PointerInput): void;
  abstract up(p: PointerInput): void;
  abstract cancel(): void;
  hover(_p: PointerInput): void {}
  leave(): void {}
}
