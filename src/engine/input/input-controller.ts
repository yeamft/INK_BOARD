import type { ToolId } from '@/types/tools';
import type { Engine } from '../engine';
import type { Vec } from '../geometry/vec';
import type { PointerInput, PointerSample, Tool } from '../tools/tool';

const DOUBLE_CLICK_MS = 350;
const DOUBLE_CLICK_PX = 8;
const PEN_ERASER_BUTTON = 32;

type Gesture =
  | { readonly kind: 'tool'; readonly pointerId: number; readonly tool: Tool; readonly pointerType: string }
  | { readonly kind: 'pan'; readonly pointerId: number; last: Vec }
  | { readonly kind: 'pinch'; center: Vec; spread: number }
  /** A pinch ended with one finger still down; wait until it lifts. */
  | { readonly kind: 'settling' };

export const isTextTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

/**
 * Turns DOM pointer, wheel and touch events into tool gestures and navigation.
 * Exactly one gesture is active at a time.
 */
export class InputController {
  private gesture: Gesture | null = null;
  private readonly touches = new Map<number, Vec>();
  private readonly abort = new AbortController();
  private spaceHeld = false;
  private stylusSeen = false;
  private clicks = { count: 0, time: 0, at: { x: 0, y: 0 } };

  constructor(private readonly engine: Engine, private readonly host: HTMLElement) {
    const { signal } = this.abort;
    host.addEventListener('pointerdown', (e) => this.onDown(e), { signal });
    host.addEventListener('pointermove', (e) => this.onMove(e), { signal });
    host.addEventListener('pointerup', (e) => this.onUp(e), { signal });
    host.addEventListener('pointercancel', (e) => this.onCancel(e), { signal });
    host.addEventListener('pointerleave', () => !this.gesture && this.engine.activeTool.leave(), { signal });
    host.addEventListener('wheel', (e) => this.onWheel(e), { signal, passive: false });
    host.addEventListener('contextmenu', (e) => this.onContextMenu(e), { signal });
    // Safari still scrolls and magnifies unless touch events are cancelled too.
    host.addEventListener('touchstart', (e) => e.preventDefault(), { signal, passive: false });
    window.addEventListener('keydown', (e) => this.onSpace(e, true), { signal });
    window.addEventListener('keyup', (e) => this.onSpace(e, false), { signal });
    window.addEventListener('blur', () => this.setSpace(false), { signal });
  }

  destroy(): void {
    this.cancelGesture();
    this.abort.abort();
  }

  cursor(): string | null {
    if (this.gesture?.kind === 'pan') return 'grabbing';
    return this.spaceHeld ? 'grab' : null;
  }

  cancelGesture(): void {
    const g = this.gesture;
    if (!g) return;
    this.gesture = this.touches.size > 0 ? { kind: 'settling' } : null;
    if (g.kind === 'tool') g.tool.cancel();
    this.engine.setBusy(false);
    this.engine.refreshCursor();
  }

  private onDown(e: PointerEvent): void {
    this.engine.stopFlight();
    this.engine.stopEditing();
    this.engine.focus();
    if (e.pointerType === 'pen' && !this.stylusSeen) {
      this.stylusSeen = true;
      this.engine.events.emit('stylus', undefined);
    }
    if (e.pointerType === 'touch') {
      // Palm rejection: ignore skin contact while the stylus is on the glass.
      if (this.gesture?.kind === 'tool' && this.gesture.pointerType === 'pen') return;
      this.touches.set(e.pointerId, this.local(e));
      this.capture(e);
      if (this.touches.size === 2) return this.startPinch();
      if (this.gesture) return;
      if (this.engine.options.penOnly) return this.startPan(e);
    } else {
      // The stylus takes over from a palm that landed first.
      if (e.pointerType === 'pen') this.touches.clear();
      if (this.gesture && e.pointerType === 'pen') {
        this.cancelGesture();
        this.gesture = null;
      }
      if (this.gesture) return;
      this.capture(e);
      if (e.button === 1 || (e.button === 0 && this.spaceHeld)) {
        e.preventDefault();
        return this.startPan(e);
      }
      const eraser = e.pointerType === 'pen' && (e.buttons & PEN_ERASER_BUTTON) !== 0;
      if (e.button !== 0 && !eraser) return;
      if (eraser && !this.engine.readOnly) return this.startTool(e, 'eraser');
    }
    this.startTool(e, this.engine.tool);
  }

  private startTool(e: PointerEvent, id: ToolId): void {
    const tool = this.engine.toolById(id);
    this.gesture = { kind: 'tool', pointerId: e.pointerId, tool, pointerType: e.pointerType };
    this.countClick(e);
    this.engine.setBusy(true);
    tool.down(this.input(e));
  }

  private startPan(e: PointerEvent): void {
    this.gesture = { kind: 'pan', pointerId: e.pointerId, last: this.local(e) };
    this.engine.refreshCursor();
  }

  private startPinch(): void {
    // The first finger may have started a stroke; it was never meant to draw.
    if (this.gesture?.kind === 'tool') this.gesture.tool.cancel();
    this.engine.setBusy(false);
    this.gesture = { kind: 'pinch', ...this.pinch() };
  }

  private onMove(e: PointerEvent): void {
    const g = this.gesture;
    if (this.touches.has(e.pointerId)) this.touches.set(e.pointerId, this.local(e));
    if (!g) {
      if (e.pointerType !== 'touch' && !this.spaceHeld) this.engine.activeTool.hover(this.input(e));
      return;
    }
    if (g.kind === 'tool' && g.pointerId === e.pointerId) {
      g.tool.move(this.input(e));
    } else if (g.kind === 'pan' && g.pointerId === e.pointerId) {
      const at = this.local(e);
      this.engine.camera.panBy(at.x - g.last.x, at.y - g.last.y);
      g.last = at;
    } else if (g.kind === 'pinch' && this.touches.has(e.pointerId)) {
      const { center, spread } = this.pinch();
      const { camera } = this.engine;
      camera.panBy(center.x - g.center.x, center.y - g.center.y);
      if (g.spread > 0 && spread > 0) camera.zoomAt(center, (camera.zoom * spread) / g.spread);
      g.center = center;
      g.spread = spread;
    }
  }

  private onUp(e: PointerEvent): void {
    this.touches.delete(e.pointerId);
    const g = this.gesture;
    if (!g) return;
    if (g.kind === 'pinch' || g.kind === 'settling') {
      this.gesture = this.touches.size > 0 ? { kind: 'settling' } : null;
    } else if (g.pointerId === e.pointerId) {
      this.gesture = null;
      if (g.kind === 'tool') {
        g.tool.up(this.input(e));
        this.engine.setBusy(false);
      }
    }
    this.engine.refreshCursor();
  }

  private onCancel(e: PointerEvent): void {
    this.touches.delete(e.pointerId);
    const g = this.gesture;
    if (!g) return;
    if ('pointerId' in g && g.pointerId !== e.pointerId) return;
    this.cancelGesture();
    if (this.touches.size === 0) this.gesture = null;
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    if (this.gesture?.kind === 'tool') return;
    this.engine.stopFlight();
    const { camera } = this.engine;
    const unit = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 18 : e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? 400 : 1;
    if (e.ctrlKey || e.metaKey) {
      // Trackpad pinches arrive as small ctrl+wheel deltas, mouse notches as large ones.
      const delta = Math.max(-60, Math.min(60, e.deltaY * unit));
      camera.zoomAt(this.local(e), camera.zoom * Math.exp(-delta * 0.006));
      this.engine.refreshCursor();
    } else {
      const swap = e.shiftKey && e.deltaX === 0;
      camera.panBy(-(swap ? e.deltaY : e.deltaX) * unit, swap ? 0 : -e.deltaY * unit);
    }
  }

  private onContextMenu(e: MouseEvent): void {
    e.preventDefault();
    // Touch and pen long-presses also fire this; they must not interrupt writing.
    if (this.gesture || (e as PointerEvent).pointerType === 'touch' || (e as PointerEvent).pointerType === 'pen') return;
    if (this.engine.readOnly) return;
    const at = this.local(e);
    const hit = this.engine.hit(this.engine.camera.toWorld(at), 6, true);
    if (hit && !this.engine.selection.has(hit.id)) {
      if (this.engine.tool !== 'select') this.engine.setTool('select');
      this.engine.selectWithGroups([hit.id]);
    } else if (!hit) {
      this.engine.setSelection([]);
    }
    this.engine.events.emit('contextmenu', { x: e.clientX, y: e.clientY });
  }

  private onSpace(e: KeyboardEvent, down: boolean): void {
    if (e.code !== 'Space') return;
    if (down) {
      const target = e.target as HTMLElement | null;
      if (isTextTarget(target) || target?.closest?.('button, a, [role="menu"], [role="dialog"], [role="slider"]')) return;
      e.preventDefault();
    }
    this.setSpace(down);
  }

  private setSpace(held: boolean): void {
    if (held === this.spaceHeld) return;
    this.spaceHeld = held;
    this.engine.refreshCursor();
  }

  private countClick(e: PointerEvent): void {
    const at = this.local(e);
    const c = this.clicks;
    const again = e.timeStamp - c.time < DOUBLE_CLICK_MS && Math.hypot(at.x - c.at.x, at.y - c.at.y) < DOUBLE_CLICK_PX;
    this.clicks = { count: again ? c.count + 1 : 1, time: e.timeStamp, at };
  }

  private pinch(): { center: Vec; spread: number } {
    const [a, b] = [...this.touches.values()];
    return { center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, spread: Math.hypot(a.x - b.x, a.y - b.y) };
  }

  private capture(e: PointerEvent): void {
    try {
      this.host.setPointerCapture(e.pointerId);
    } catch {
      // The pointer can already be gone (or synthetic); capture is only a nicety.
    }
  }

  private local(e: MouseEvent): Vec {
    const r = this.host.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private sample(e: PointerEvent): PointerSample {
    const screen = this.local(e);
    return {
      screen, world: this.engine.camera.toWorld(screen),
      // Mice and most fingers report a constant; only pens measure real force.
      pressure: e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : null,
      tilt: Math.hypot(e.tiltX ?? 0, e.tiltY ?? 0), time: e.timeStamp,
    };
  }

  private input(e: PointerEvent): PointerInput {
    const coalesced = e.type === 'pointermove' ? e.getCoalescedEvents?.() ?? [] : [];
    return {
      ...this.sample(e), pointerType: e.pointerType, shift: e.shiftKey, alt: e.altKey, mod: e.ctrlKey || e.metaKey,
      clicks: this.clicks.count, samples: (coalesced.length > 0 ? coalesced : [e]).map((c) => this.sample(c)),
    };
  }
}
