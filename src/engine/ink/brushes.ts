import type { BrushId } from '@/types/document';

export interface BrushSpec {
  readonly label: string;
  readonly hint: string;
  /** Width response to pressure at full sensitivity, 0–1. */
  readonly thinning: number;
  /** Taper length at each end, as a multiple of the stroke size. */
  readonly taper: readonly [number, number];
  readonly grain?: boolean;
  /** Fixed nib angle in radians; switches to the broad-nib outline. */
  readonly nibAngle?: number;
  readonly defaultSize: number;
  readonly defaultOpacity: number;
}

export const BRUSH_SPECS: Record<BrushId, BrushSpec> = {
  ballpoint: { label: 'Ballpoint', hint: 'Even, dependable line', thinning: 0.35, taper: [0, 0], defaultSize: 3, defaultOpacity: 1 },
  fountain: { label: 'Fountain pen', hint: 'Responsive everyday ink', thinning: 0.95, taper: [0, 2], defaultSize: 4, defaultOpacity: 1 },
  brush: { label: 'Brush', hint: 'Long tapers, bold swells', thinning: 1.4, taper: [5, 9], defaultSize: 12, defaultOpacity: 1 },
  marker: { label: 'Marker', hint: 'Solid, constant width', thinning: 0, taper: [0, 0], defaultSize: 9, defaultOpacity: 1 },
  pencil: { label: 'Pencil', hint: 'Soft graphite grain', thinning: 0.7, taper: [1, 1], grain: true, defaultSize: 4, defaultOpacity: 0.9 },
  calligraphy: { label: 'Calligraphy', hint: 'Broad nib held at 40°', thinning: 0.4, taper: [0, 0], nibAngle: (-40 * Math.PI) / 180, defaultSize: 10, defaultOpacity: 1 },
  highlighter: { label: 'Highlighter', hint: 'Translucent wash', thinning: 0, taper: [0, 0], defaultSize: 22, defaultOpacity: 0.55 },
};
