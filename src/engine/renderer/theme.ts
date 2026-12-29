import type { Color } from '@/types/document';

export type ThemeName = 'light' | 'dark';

export interface CanvasTheme {
  readonly name: ThemeName;
  readonly canvas: string;
  readonly paper: string;
  readonly ink: string;
  readonly grid: string;
  readonly accent: string;
  readonly handle: string;
}

export const THEMES: Record<ThemeName, CanvasTheme> = {
  light: { name: 'light', canvas: '#FAFAFA', paper: '#FFFFFF', ink: '#18181B', grid: '#D4D4D8', accent: '#6366F1', handle: '#FFFFFF' },
  dark: { name: 'dark', canvas: '#131316', paper: '#1C1C20', ink: '#F4F4F5', grid: '#34343A', accent: '#818CF8', handle: '#1C1C20' },
};

export const resolveColor = (color: Color, theme: CanvasTheme): string => (color === 'auto' ? theme.ink : color);

/** Readable ink for text sitting on a solid fill. */
export function contrastInk(fill: string): string {
  const v = parseInt(fill.slice(1), 16);
  const luminance = 0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255);
  return luminance > 140 ? '#18181B' : '#FAFAFA';
}
