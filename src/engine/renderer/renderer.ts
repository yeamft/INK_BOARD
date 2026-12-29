import type { Background, InkElement } from '@/types/document';
import type { Camera } from '../camera/camera';
import { intersects, type Bounds } from '../geometry/bounds';
import { paintBounds } from '../geometry/element-geometry';
import type { ElementChange, Scene } from '../scene';
import { drawBackground, type PixelRect } from './draw-background';
import { drawElement, highlightBlend } from './draw-element';
import { drawOverlay, type OverlayModel } from './draw-overlay';
import { THEMES, type ThemeName } from './theme';
import { viewOf, type View } from './view';

export interface RenderSource {
  readonly scene: Scene;
  readonly camera: Camera;
  /** Element being created that is not part of the scene yet. */
  liveElement(): InkElement | null;
  overlay(): OverlayModel;
  image(assetId: string): HTMLImageElement | null | undefined;
}

export interface RenderStats { fullMs: number; frameMs: number; mode: 'idle' | 'full' | 'partial' | 'scroll' | 'preview' }

/** Above this cost, zooming shows a scaled snapshot and redraws once it settles. */
const SLOW_FRAME = 9;
const SETTLE_MS = 110;
const MAX_DIRTY = 24;

/**
 * Draws the board onto three stacked canvases: committed content, the stroke in
 * progress, and selection chrome. Work is limited to what changed:
 *  - edits repaint only their dirty rectangles
 *  - pans shift existing pixels and paint the exposed strips
 *  - expensive zooms preview a snapshot, then redraw sharply
 */
export class Renderer {
  readonly stats: RenderStats = { fullMs: 0, frameMs: 0, mode: 'idle' };
  private readonly sceneCanvas = createLayer();
  private readonly liveCanvas = createLayer();
  private readonly overlayCanvas = createLayer();
  private readonly ctx = this.sceneCanvas.getContext('2d', { alpha: false })!;
  private readonly liveCtx = this.liveCanvas.getContext('2d')!;
  private readonly overlayCtx = this.overlayCanvas.getContext('2d')!;
  private snapshot: { canvas: HTMLCanvasElement; view: View } | null = null;
  private frame = 0;
  private settle = 0;
  private dpr = 1;
  private painted: View | null = null;
  private dirty: Bounds[] = [];
  private everything = true;
  private liveDirty = false;
  private theme: ThemeName = 'light';
  private background: Background = 'dots';
  private editingId: string | null = null;
  private readonly unsubscribe: () => void;

  constructor(host: HTMLElement, private readonly source: RenderSource) {
    host.append(this.sceneCanvas, this.liveCanvas, this.overlayCanvas);
    this.unsubscribe = source.scene.events.on('change', (changes) => this.onSceneChange(changes));
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.settle);
    this.unsubscribe();
    for (const canvas of [this.sceneCanvas, this.liveCanvas, this.overlayCanvas]) canvas.remove();
  }

  resize(width: number, height: number, dpr: number): void {
    this.dpr = dpr;
    for (const canvas of [this.sceneCanvas, this.liveCanvas, this.overlayCanvas]) {
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
    }
    this.liveDirty = true;
    this.invalidateAll();
    this.flush(); // Resizing clears canvases; repaint now to avoid a blank frame.
  }

  setTheme(theme: ThemeName): void {
    this.theme = theme;
    this.liveCanvas.style.mixBlendMode = 'normal';
    this.invalidateAll();
  }

  setBackground(background: Background): void {
    this.background = background;
    this.invalidateAll();
  }

  setEditing(id: string | null): void {
    for (const each of [this.editingId, id]) {
      const el = each && this.source.scene.get(each);
      if (el) this.dirty.push(paintBounds(el));
    }
    this.editingId = id;
    this.schedule();
  }

  invalidateAll(): void {
    this.everything = true;
    this.schedule();
  }

  invalidateLive(): void {
    this.liveDirty = true;
    this.schedule();
  }

  /** Requests a frame; the camera and overlay are always re-read. */
  schedule(): void {
    if (this.frame === 0) this.frame = requestAnimationFrame(() => this.flush());
  }

  flush(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    const start = performance.now();
    const view = viewOf(this.source.camera.current, this.dpr);
    this.paintScene(view);
    if (this.liveDirty || this.liveCanvas.dataset.used) this.paintLive(view);
    drawOverlay(this.overlayCtx, this.source.overlay(), this.source.camera, this.dpr, THEMES[this.theme]);
    this.stats.frameMs = performance.now() - start;
  }

  private onSceneChange(changes: readonly ElementChange[]): void {
    if (changes.length > 400) {
      this.everything = true;
    } else {
      for (const { before, after } of changes) {
        if (before) this.dirty.push(paintBounds(before));
        if (after) this.dirty.push(paintBounds(after));
      }
    }
    this.schedule();
  }

  private paintScene(view: View): void {
    const prev = this.painted;
    const { width, height } = this.sceneCanvas;
    if (this.everything || !prev) return this.paintFull(view);
    if (prev.k !== view.k) {
      if (this.stats.fullMs > SLOW_FRAME && this.dirty.length === 0) return this.paintPreview(view);
      return this.paintFull(view);
    }
    if (this.snapshot) return this.stats.fullMs > SLOW_FRAME && this.dirty.length === 0 ? this.paintPreview(view) : this.paintFull(view);

    const dx = view.ox - prev.ox;
    const dy = view.oy - prev.oy;
    const rects: PixelRect[] = [];
    if (dx !== 0 || dy !== 0) {
      if (Math.abs(dx) >= width || Math.abs(dy) >= height) return this.paintFull(view);
      this.ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.ctx.globalAlpha = 1;
      this.ctx.globalCompositeOperation = 'copy';
      this.ctx.drawImage(this.sceneCanvas, dx, dy);
      this.ctx.globalCompositeOperation = 'source-over';
      if (dx !== 0) rects.push({ x: dx > 0 ? 0 : width + dx, y: 0, w: Math.abs(dx), h: height });
      if (dy !== 0) rects.push({ x: 0, y: dy > 0 ? 0 : height + dy, w: width, h: Math.abs(dy) });
      this.stats.mode = 'scroll';
    }
    const edits = this.dirtyRects(view);
    if (edits.length) this.stats.mode = 'partial';
    rects.push(...edits);
    this.dirty = [];
    this.painted = view;
    if (rects.length === 0) return;
    if (rects.reduce((sum, r) => sum + r.w * r.h, 0) > width * height * 1.2) return this.paintFull(view);
    for (const rect of rects) this.paintRegion(rect, view);
  }

  private paintFull(view: View): void {
    const start = performance.now();
    clearTimeout(this.settle);
    this.snapshot = null;
    this.paintRegion({ x: 0, y: 0, w: this.sceneCanvas.width, h: this.sceneCanvas.height }, view);
    this.painted = view;
    this.dirty = [];
    this.everything = false;
    this.stats.mode = 'full';
    this.stats.fullMs = performance.now() - start;
  }

  private paintPreview(view: View): void {
    if (!this.snapshot) {
      const canvas = document.createElement('canvas');
      canvas.width = this.sceneCanvas.width;
      canvas.height = this.sceneCanvas.height;
      canvas.getContext('2d', { alpha: false })!.drawImage(this.sceneCanvas, 0, 0);
      this.snapshot = { canvas, view: this.painted! };
    }
    const { canvas, view: from } = this.snapshot;
    const s = view.k / from.k;
    // Too far from the snapshot to be a believable stand-in.
    if (s < 0.5 || s > 2.5) return this.paintFull(view);
    const { ctx } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = THEMES[this.theme].canvas;
    ctx.fillRect(0, 0, this.sceneCanvas.width, this.sceneCanvas.height);
    ctx.drawImage(canvas, view.ox - from.ox * s, view.oy - from.oy * s, canvas.width * s, canvas.height * s);
    this.painted = view;
    this.stats.mode = 'preview';
    clearTimeout(this.settle);
    this.settle = window.setTimeout(() => this.invalidateAll(), SETTLE_MS);
  }

  /** Converts dirty world bounds to pixel-aligned rects, merging those that overlap. */
  private dirtyRects(view: View): PixelRect[] {
    const { width, height } = this.sceneCanvas;
    let rects: Bounds[] = [];
    for (const b of this.dirty) {
      let next: Bounds = {
        minX: Math.max(0, Math.floor(view.ox + b.minX * view.k) - 2), minY: Math.max(0, Math.floor(view.oy + b.minY * view.k) - 2),
        maxX: Math.min(width, Math.ceil(view.ox + b.maxX * view.k) + 2), maxY: Math.min(height, Math.ceil(view.oy + b.maxY * view.k) + 2),
      };
      if (next.minX >= next.maxX || next.minY >= next.maxY) continue;
      const force = rects.length >= MAX_DIRTY;
      rects = rects.filter((r) => {
        if (!force && !intersects(r, next)) return true;
        next = {
          minX: Math.min(r.minX, next.minX), minY: Math.min(r.minY, next.minY),
          maxX: Math.max(r.maxX, next.maxX), maxY: Math.max(r.maxY, next.maxY),
        };
        return false;
      });
      rects.push(next);
    }
    return rects.map((r) => ({ x: r.minX, y: r.minY, w: r.maxX - r.minX, h: r.maxY - r.minY }));
  }

  private paintRegion(rect: PixelRect, view: View): void {
    const { ctx } = this;
    const theme = THEMES[this.theme];
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.rect(rect.x, rect.y, rect.w, rect.h);
    ctx.clip();
    drawBackground(ctx, this.background, rect, view, this.dpr, theme);
    const options = { theme, editingId: this.editingId, image: (id: string) => this.source.image(id) };
    const world: Bounds = {
      minX: (rect.x - view.ox) / view.k, minY: (rect.y - view.oy) / view.k,
      maxX: (rect.x + rect.w - view.ox) / view.k, maxY: (rect.y + rect.h - view.oy) / view.k,
    };
    for (const el of this.source.scene.query(world)) drawElement(ctx, el, view, options);
    ctx.restore();
  }

  private paintLive(view: View): void {
    const ctx = this.liveCtx;
    const el = this.source.liveElement();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.liveCanvas.width, this.liveCanvas.height);
    this.liveDirty = false;
    if (!el) {
      delete this.liveCanvas.dataset.used;
      return;
    }
    this.liveCanvas.dataset.used = '1';
    // Blend like the committed highlighter so the color does not jump on release.
    const highlight = el.type === 'stroke' && el.brush === 'highlighter';
    this.liveCanvas.style.mixBlendMode = highlight ? highlightBlend(this.theme) : 'normal';
    drawElement(ctx, el, view, { theme: THEMES[this.theme], editingId: null });
  }
}

function createLayer(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
  canvas.setAttribute('aria-hidden', 'true');
  return canvas;
}
