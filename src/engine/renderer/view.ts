import type { CameraState } from '@/types/document';

/** World → device-pixel transform. The origin sits on whole pixels so panning can reuse them. */
export interface View { readonly k: number; readonly ox: number; readonly oy: number }

export const viewOf = (camera: CameraState, dpr: number): View => {
  const k = camera.zoom * dpr;
  return { k, ox: Math.round(-camera.x * k), oy: Math.round(-camera.y * k) };
};
