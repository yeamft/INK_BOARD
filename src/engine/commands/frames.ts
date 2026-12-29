import type { FrameElement, InkElement } from '@/types/document';
import { boxCenter, containsBounds, containsPoint, type Bounds } from '../geometry/bounds';
import { elementBounds } from '../geometry/element-geometry';
import type { Scene } from '../scene';

/**
 * Frames own whatever lies inside them. Membership is derived from geometry
 * rather than stored, so it can never go stale or conflict between clients.
 */
export function inFrame(el: InkElement, frame: Bounds): boolean {
  return el.type === 'frame' ? containsBounds(frame, elementBounds(el)) : containsPoint(frame, boxCenter(el));
}

export const frameContents = (scene: Scene, frame: FrameElement): InkElement[] =>
  scene.query(elementBounds(frame), true).filter((el) => el.id !== frame.id && inFrame(el, elementBounds(frame)));

/** `elements` plus everything inside the frames among them, back to front. */
export function withContents(scene: Scene, elements: readonly InkElement[]): readonly InkElement[] {
  if (!elements.some((el) => el.type === 'frame')) return elements;
  const out = new Map(elements.map((el) => [el.id, el]));
  for (const el of elements) if (el.type === 'frame') for (const child of frameContents(scene, el)) out.set(child.id, child);
  return [...out.values()].sort((a, b) => a.z - b.z);
}

/** Paint order just beneath the content a new frame encloses. */
export function frameZ(scene: Scene, bounds: Bounds, fallback: number): number {
  const all = scene.all();
  const lowest = all.findIndex((el) => inFrame(el, bounds));
  if (lowest === -1) return fallback;
  return lowest === 0 ? all[0].z - 1 : (all[lowest - 1].z + all[lowest].z) / 2;
}
