import type { Background } from '@/types/document';
import type { CanvasTheme } from './theme';
import type { View } from './view';

export const GRID_SIZE = 24;
const RULE = 32;

export interface PixelRect { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

/** World spacing of the visible grid: keeps dots 18–36 CSS px apart at any zoom. */
export const gridStep = (zoom: number): number => GRID_SIZE * 2 ** -Math.floor(Math.log2((GRID_SIZE * zoom) / 18));

export function drawBackground(ctx: CanvasRenderingContext2D, kind: Background, area: PixelRect, view: View, dpr: number, theme: CanvasTheme): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = theme.canvas;
  ctx.fillRect(area.x, area.y, area.w, area.h);
  if (kind === 'blank') return;
  const zoom = view.k / dpr;
  const step = kind === 'ruled' ? RULE : gridStep(zoom);
  const px = step * view.k;
  if (px < 5 * dpr) return;
  const line = Math.max(1, Math.round(dpr));
  const range = (origin: number, from: number, size: number): [number, number] =>
    [Math.floor((from - origin) / px) - 1, Math.ceil((from + size - origin) / px) + 1];
  const [i0, i1] = range(view.ox, area.x, area.w);
  const [j0, j1] = range(view.oy, area.y, area.h);
  // Every second line belongs to the next-coarser grid; the rest fade in as you zoom.
  const fade = Math.min(1, Math.max(0.15, (px / dpr - 16) / 8));
  const alpha = (i: number): number => (i % 2 === 0 ? 1 : fade);
  ctx.fillStyle = theme.grid;

  if (kind === 'dots') {
    const size = Math.max(2, Math.round(dpr * 1.6));
    for (const pass of [0, 1]) {
      ctx.globalAlpha = pass === 0 ? 1 : fade;
      for (let i = i0; i <= i1; i++) {
        for (let j = j0; j <= j1; j++) {
          if ((i % 2 === 0 && j % 2 === 0) !== (pass === 0)) continue;
          ctx.fillRect(Math.round(view.ox + i * px) - (size >> 1), Math.round(view.oy + j * px) - (size >> 1), size, size);
        }
      }
    }
  } else if (kind === 'isometric') {
    const slope = Math.tan(Math.PI / 6);
    ctx.strokeStyle = theme.grid;
    ctx.lineWidth = line;
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    for (let i = i0; i <= i1; i++) {
      const x = Math.round(view.ox + i * px) + 0.5;
      ctx.moveTo(x, area.y);
      ctx.lineTo(x, area.y + area.h);
    }
    const gap = px * 2 * slope;
    for (const dir of [slope, -slope]) {
      const at = (x: number): number => view.oy + dir * (x - view.ox);
      const [l, r] = [at(area.x), at(area.x + area.w)];
      const first = Math.floor((area.y - Math.max(l, r)) / gap) - 1;
      const last = Math.ceil((area.y + area.h - Math.min(l, r)) / gap) + 1;
      for (let j = first; j <= last; j++) {
        ctx.moveTo(area.x, l + j * gap);
        ctx.lineTo(area.x + area.w, r + j * gap);
      }
    }
    ctx.stroke();
  } else {
    if (kind === 'grid') {
      for (let i = i0; i <= i1; i++) {
        ctx.globalAlpha = 0.7 * alpha(i);
        ctx.fillRect(Math.round(view.ox + i * px), area.y, line, area.h);
      }
    }
    for (let j = j0; j <= j1; j++) {
      ctx.globalAlpha = kind === 'ruled' ? 0.9 : 0.7 * alpha(j);
      ctx.fillRect(area.x, Math.round(view.oy + j * px), area.w, line);
    }
  }
  ctx.globalAlpha = 1;
}
