import type { FrameElement, InkElement } from '@/types/document';
import type { Camera } from '../camera/camera';
import { boxCorners, type Bounds, type Box } from '../geometry/bounds';
import { elementOutline } from '../geometry/element-geometry';
import { handlePositions, showsEdgeHandles, SELECTION_PADDING } from '../geometry/handles';
import { curveMid, worldCurve } from '../geometry/line';
import type { Guide } from '../geometry/snapping';
import type { Vec } from '../geometry/vec';
import type { CanvasTheme } from './theme';

/** Everything the interaction layer wants drawn above the board. */
export interface OverlayModel {
  readonly selected: readonly InkElement[];
  readonly box: Box | null;
  /** Extra world-space margin around the box for thick ink. */
  readonly margin: number;
  readonly handles: boolean;
  readonly hovered: InkElement | null;
  readonly rotatable: boolean;
  readonly marquee: Bounds | null;
  readonly lasso: readonly Vec[];
  readonly guides: readonly Guide[];
  /** Visible frames; their titles keep a constant size on screen. */
  readonly frames: readonly FrameElement[];
}

export const FRAME_TITLE_HEIGHT = 20;
const TITLE_FONT = "500 12px 'Inter Variable', system-ui, sans-serif";

/** Longest title that fits the frame's width on screen. */
function fitTitle(ctx: CanvasRenderingContext2D, name: string, width: number): string {
  if (ctx.measureText(name).width <= width) return name;
  let n = name.length;
  while (n > 0 && ctx.measureText(`${name.slice(0, n)}…`).width > width) n--;
  return n > 0 ? `${name.slice(0, n)}…` : '';
}

function drawGuides(ctx: CanvasRenderingContext2D, guides: readonly Guide[], camera: Camera): void {
  ctx.strokeStyle = GUIDE_COLOR;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const g of guides) {
    const point = (along: number, across: number): Vec => camera.toScreen(g.axis === 'x' ? { x: along, y: across } : { x: across, y: along });
    const line = (a: Vec, b: Vec): void => {
      ctx.moveTo(Math.round(a.x) + 0.5, Math.round(a.y) + 0.5);
      ctx.lineTo(Math.round(b.x) + 0.5, Math.round(b.y) + 0.5);
    };
    if (g.kind === 'line') {
      line(point(g.at, g.from), point(g.at, g.to));
    } else {
      const tick = 4 / camera.zoom;
      line(point(g.from, g.at), point(g.to, g.at));
      for (const end of [g.from, g.to]) line(point(end, g.at - tick), point(end, g.at + tick));
    }
  }
  ctx.stroke();
}
const GUIDE_COLOR = '#EC4899';

export function drawOverlay(ctx: CanvasRenderingContext2D, m: OverlayModel, camera: Camera, dpr: number, theme: CanvasTheme): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineJoin = 'round';

  ctx.font = TITLE_FONT;
  ctx.textBaseline = 'alphabetic';
  for (const frame of m.frames) {
    const at = camera.toScreen(frame);
    ctx.fillStyle = m.selected.includes(frame) ? theme.accent : theme.name === 'light' ? '#71717A' : '#A1A1AA';
    ctx.fillText(fitTitle(ctx, frame.name, frame.w * camera.zoom), at.x, at.y - 8);
  }
  if (m.guides.length > 0) drawGuides(ctx, m.guides, camera);
  ctx.strokeStyle = theme.accent;

  const trace = (points: readonly Vec[], closed: boolean): void => {
    ctx.beginPath();
    points.forEach((p, i) => {
      const s = camera.toScreen(p);
      if (i === 0) ctx.moveTo(s.x, s.y);
      else ctx.lineTo(s.x, s.y);
    });
    if (closed) ctx.closePath();
    ctx.stroke();
  };

  if (m.hovered) {
    const outline = elementOutline(m.hovered);
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1.5;
    trace(outline.points, outline.closed);
    ctx.globalAlpha = 1;
  }

  // Outline members of a multi-selection, unless there are too many to be useful.
  if (m.selected.length > 1 && m.selected.length <= 200) {
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1;
    for (const el of m.selected) trace(boxCorners(el), true);
    ctx.globalAlpha = 1;
  }

  const single = m.selected.length === 1 ? m.selected[0] : null;
  if (single?.type === 'line') {
    if (m.handles) {
      const c = worldCurve(single);
      drawKnob(ctx, camera.toScreen(c.a), 5, theme);
      drawKnob(ctx, camera.toScreen(c.b), 5, theme);
      drawKnob(ctx, camera.toScreen(curveMid(c)), 4, theme, true);
    }
  } else if (m.box) {
    const pad = m.margin + SELECTION_PADDING / camera.zoom;
    ctx.lineWidth = 1.25;
    trace(boxCorners({ ...m.box, x: m.box.x - pad, y: m.box.y - pad, w: m.box.w + pad * 2, h: m.box.h + pad * 2 }), true);
    if (m.handles) {
      const h = handlePositions(m.box, m.margin, camera);
      if (m.rotatable) {
        ctx.beginPath();
        ctx.moveTo(h.rotateStem.x, h.rotateStem.y);
        ctx.lineTo(h.rotate.x, h.rotate.y);
        ctx.stroke();
        drawKnob(ctx, h.rotate, 4.5, theme);
      }
      const edges = showsEdgeHandles(m.box, camera.zoom);
      for (const { at, handle } of h.resize) {
        const corner = handle.x !== 0 && handle.y !== 0;
        if (corner || (edges && !(single?.type === 'text' && handle.y !== 0))) drawGrip(ctx, at, corner, handle.x === 0, m.box.rotation, theme);
      }
    }
  }

  if (m.lasso.length > 1) {
    ctx.lineWidth = 1.5;
    ctx.fillStyle = theme.accent;
    trace(m.lasso, true);
    ctx.globalAlpha = 0.08;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  if (m.marquee) {
    const a = camera.toScreen({ x: m.marquee.minX, y: m.marquee.minY });
    const b = camera.toScreen({ x: m.marquee.maxX, y: m.marquee.maxY });
    ctx.fillStyle = theme.accent;
    ctx.globalAlpha = 0.08;
    ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 1;
    ctx.strokeRect(a.x + 0.5, a.y + 0.5, b.x - a.x, b.y - a.y);
    ctx.globalAlpha = 1;
  }
}

function drawKnob(ctx: CanvasRenderingContext2D, p: Vec, r: number, theme: CanvasTheme, solid = false): void {
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fillStyle = solid ? theme.accent : theme.handle;
  ctx.lineWidth = 1.5;
  ctx.fill();
  ctx.stroke();
}

function drawGrip(ctx: CanvasRenderingContext2D, p: Vec, corner: boolean, horizontal: boolean, rotation: number, theme: CanvasTheme): void {
  const [w, h] = corner ? [9, 9] : horizontal ? [14, 5] : [5, 14];
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(rotation);
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, 2.5);
  ctx.fillStyle = theme.handle;
  ctx.lineWidth = 1.5;
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
