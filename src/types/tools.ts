import type { Align, BrushId, Color, Dash, FontId, Head, ShapeKind } from './document';

export const TOOLS = ['select', 'hand', 'pen', 'highlighter', 'eraser', 'text', 'sticky', 'shape', 'line', 'arrow', 'lasso', 'frame', 'region'] as const;
export type ToolId = (typeof TOOLS)[number];

export interface InkStyle {
  brush: BrushId;
  color: Color;
  size: number;
  opacity: number;
  smoothing: number;
  stabilization: number;
  sensitivity: number;
  /** -1 (soft, light touch goes far) … 1 (firm). */
  pressureCurve: number;
}

export type EraserMode = 'stroke' | 'partial' | 'object';

export interface ToolStyles {
  pen: InkStyle;
  highlighter: InkStyle;
  eraser: { mode: EraserMode; size: number };
  shape: { kind: ShapeKind; stroke: Color; fill: Color; strokeWidth: number; dash: Dash };
  line: { color: Color; strokeWidth: number; dash: Dash; startHead: Head; endHead: Head };
  text: {
    font: FontId; fontSize: number; bold: boolean; italic: boolean;
    underline: boolean; strike: boolean; align: Align; textColor: Color;
  };
  sticky: { color: Color; font: FontId; align: Align };
}

export const DEFAULT_STYLES: ToolStyles = {
  pen: { brush: 'fountain', color: 'auto', size: 4, opacity: 1, smoothing: 0.5, stabilization: 0.3, sensitivity: 0.5, pressureCurve: 0 },
  highlighter: { brush: 'highlighter', color: '#FDE047', size: 22, opacity: 0.55, smoothing: 0.6, stabilization: 0.45, sensitivity: 0, pressureCurve: 0 },
  eraser: { mode: 'stroke', size: 20 },
  shape: { kind: 'rectangle', stroke: 'auto', fill: 'none', strokeWidth: 2, dash: 'solid' },
  line: { color: 'auto', strokeWidth: 2, dash: 'solid', startHead: 'none', endHead: 'arrow' },
  text: { font: 'sans', fontSize: 24, bold: false, italic: false, underline: false, strike: false, align: 'left', textColor: 'auto' },
  sticky: { color: '#FDE68A', font: 'sans', align: 'center' },
};
