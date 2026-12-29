import type { Camera } from '../camera/camera';
import { boxCenter, type Box } from './bounds';
import type { Handle } from './transform';
import { rotate, type Vec } from './vec';

/** Gap between content and its selection frame, in CSS pixels. */
export const SELECTION_PADDING = 6;
const ROTATE_OFFSET = 24;

const HANDLES: readonly Handle[] = [
  { x: -1, y: -1 }, { x: 1, y: -1 }, { x: 1, y: 1 }, { x: -1, y: 1 },
  { x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 },
];

export interface HandlePositions {
  /** Screen coordinates; corners come first. */
  readonly resize: readonly { readonly handle: Handle; readonly at: Vec }[];
  readonly rotate: Vec;
  readonly rotateStem: Vec;
}

export function handlePositions(box: Box, margin: number, camera: Camera): HandlePositions {
  const c = camera.toScreen(boxCenter(box));
  const hw = (box.w / 2 + margin) * camera.zoom + SELECTION_PADDING;
  const hh = (box.h / 2 + margin) * camera.zoom + SELECTION_PADDING;
  const at = (x: number, y: number): Vec => {
    const p = rotate({ x, y }, box.rotation);
    return { x: c.x + p.x, y: c.y + p.y };
  };
  return {
    resize: HANDLES.map((handle) => ({ handle, at: at(handle.x * hw, handle.y * hh) })),
    // Below the frame, clear of the floating selection toolbar above it.
    rotate: at(0, hh + ROTATE_OFFSET),
    rotateStem: at(0, hh),
  };
}

/** Edge grips would crowd the corners of very small selections. */
export const showsEdgeHandles = (box: Box, zoom: number): boolean => Math.min(box.w, box.h) * zoom > 28;

const CURSORS = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'] as const;

export function resizeCursor(handle: Handle, rotation: number): string {
  const angle = Math.atan2(handle.y, handle.x) + rotation;
  return CURSORS[((Math.round(angle / (Math.PI / 4)) % 4) + 4) % 4];
}
