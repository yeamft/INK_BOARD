import type { InkElement, LineElement } from '@/types/document';
import { cloneElements, expandGroups } from '../commands/element-ops';
import { withContents } from '../commands/frames';
import { boxBounds, boxCenter, containsPoint, expand, type Bounds, type Box } from '../geometry/bounds';
import { elementBounds, elementOutline, inkMargin, selectionBox } from '../geometry/element-geometry';
import { handlePositions, resizeCursor, SELECTION_PADDING, showsEdgeHandles } from '../geometry/handles';
import { elementInMarquee, pointInPolygon } from '../geometry/hit-test';
import { bendThrough, curveMid, lineGeometry, worldCurve } from '../geometry/line';
import { resizeBox, resizeElement, rotateElement, translateElement, type Handle } from '../geometry/transform';
import { snapBounds, type Guide, type SnapEdges } from '../geometry/snapping';
import { dist, rotateAbout, sub, type Vec } from '../geometry/vec';
import { snapAngle } from './line-tool';
import type { TextTool } from './text-tools';
import { hitRadius, Tool, type PointerInput } from './tool';

type LinePart = 'start' | 'end' | 'bend';

type Target =
  | { readonly kind: 'line'; readonly part: LinePart; readonly el: LineElement }
  | { readonly kind: 'resize'; readonly handle: Handle }
  | { readonly kind: 'rotate' };

type State =
  | { readonly name: 'idle' }
  /** Pressed, but not yet moved far enough to be a drag. */
  | { readonly name: 'pressing'; readonly from: PointerInput; readonly onClick: () => void }
  | { readonly name: 'moving'; readonly from: Vec; readonly originals: readonly InkElement[] }
  | { readonly name: 'resizing'; readonly from: Vec; readonly originals: readonly InkElement[]; readonly box: Box; readonly handle: Handle }
  | { readonly name: 'rotating'; readonly start: number; readonly originals: readonly InkElement[]; readonly origin: Vec }
  | { readonly name: 'reshaping'; readonly part: LinePart; readonly original: LineElement }
  | { readonly name: 'marquee'; readonly from: Vec; readonly base: ReadonlySet<string> };

const IDLE: State = { name: 'idle' };
const DRAG_THRESHOLD = 4;
const ROTATE_STEP = Math.PI / 12;

export class SelectTool extends Tool {
  marquee: Bounds | null = null;
  guides: readonly Guide[] = [];
  /** Bounds the current gesture can snap to, collected once when it starts. */
  private neighbours: readonly Bounds[] = [];
  private state: State = IDLE;
  private hoveredId: string | null = null;

  get moving(): boolean {
    return this.state.name === 'moving';
  }

  hovered(): InkElement | null {
    return this.hoveredId && !this.engine.selection.has(this.hoveredId) ? this.engine.scene.get(this.hoveredId) ?? null : null;
  }

  cursor(): string {
    return 'default';
  }

  override hover(p: PointerInput): void {
    const target = this.targetAt(p);
    const hit = target ? null : this.engine.hit(p.world, hitRadius(p));
    this.engine.refreshCursor(
      target?.kind === 'resize' ? resizeCursor(target.handle, selectionBox(this.engine.selected())?.rotation ?? 0)
        : target?.kind === 'rotate' ? 'grab'
        : target ? 'pointer'
        : hit || this.insideSelection(p) ? 'move' : 'default',
    );
    if (hit?.id !== (this.hoveredId ?? undefined)) {
      this.hoveredId = hit?.id ?? null;
      this.engine.renderer?.schedule();
    }
  }

  override leave(): void {
    this.hoveredId = null;
    this.engine.renderer?.schedule();
  }

  down(p: PointerInput): void {
    const { engine } = this;
    const target = this.targetAt(p);
    const originals = engine.selected();
    if (target?.kind === 'line') {
      engine.begin('Reshape line');
      this.state = { name: 'reshaping', part: target.part, original: target.el };
      return;
    }
    if (target) {
      const box = selectionBox(originals)!;
      const origin = boxCenter(box);
      this.collectNeighbours(originals);
      engine.begin(target.kind === 'rotate' ? 'Rotate' : 'Resize');
      this.state = target.kind === 'rotate'
        ? { name: 'rotating', originals, origin, start: Math.atan2(p.world.y - origin.y, p.world.x - origin.x) }
        : { name: 'resizing', originals, box, handle: target.handle, from: p.world };
      return;
    }

    const hit = engine.hit(p.world, hitRadius(p));
    if (p.clicks === 2 && !p.shift) return this.doubleClick(p, hit);

    if (hit) {
      const wasSelected = engine.selection.has(hit.id);
      if (p.shift) {
        const ids = expandGroups(engine.scene, [hit.id]);
        if (!wasSelected) engine.setSelection([...engine.selection, ...ids]);
        this.press(p, () => wasSelected && engine.setSelection([...engine.selection].filter((id) => !ids.has(id))));
      } else {
        if (!wasSelected) engine.selectWithGroups([hit.id]);
        this.press(p, () => engine.selectWithGroups([hit.id]));
      }
    } else if (this.insideSelection(p) && !p.shift) {
      this.press(p, () => engine.setSelection([]));
    } else {
      if (!p.shift) engine.setSelection([]);
      this.state = { name: 'marquee', from: p.world, base: new Set(engine.selection) };
    }
  }

  move(p: PointerInput): void {
    const { engine, state } = this;
    switch (state.name) {
      case 'pressing':
        if (dist(state.from.screen, p.screen) < DRAG_THRESHOLD) return;
        this.startMoving(state.from);
        return this.move(p);
      case 'moving': {
        let d = sub(p.world, state.from);
        if (p.shift) d = Math.abs(d.x) > Math.abs(d.y) ? { x: d.x, y: 0 } : { x: 0, y: d.y };
        const box = boxBounds(selectionBox(state.originals)!);
        const at = engine.snap({ x: box.minX + d.x, y: box.minY + d.y });
        const moved = { minX: at.x, minY: at.y, maxX: at.x + box.maxX - box.minX, maxY: at.y + box.maxY - box.minY };
        const snap = this.guide(moved, p);
        this.replace(state.originals, (el) => translateElement(el, at.x + snap.dx - box.minX, at.y + snap.dy - box.minY));
        return;
      }
      case 'resizing': {
        const { box, handle, originals } = state;
        const only = originals.length === 1 ? originals[0] : null;
        // Rotated or typographic content would distort, so it always scales evenly.
        const rigid = only ? only.type === 'text' : originals.some((el) => el.type === 'text' || el.rotation !== 0);
        const keepsShape = originals.every((el) => el.type === 'stroke' || el.type === 'image');
        const corner = handle.x !== 0 && handle.y !== 0;
        const lockAspect = corner ? rigid || keepsShape !== p.shift : rigid && !only;
        let delta = sub(p.world, state.from);
        if (box.rotation === 0 && engine.options.snapToGrid) {
          const edge = { x: handle.x > 0 ? box.x + box.w : box.x, y: handle.y > 0 ? box.y + box.h : box.y };
          delta = sub(engine.snap({ x: edge.x + delta.x, y: edge.y + delta.y }), edge);
        }
        if (box.rotation === 0 && !lockAspect && !p.alt) {
          const edges = (v: number): SnapEdges => (v < 0 ? ['min'] : v > 0 ? ['max'] : []);
          const snap = this.guide({
            minX: box.x + (handle.x < 0 ? delta.x : 0), minY: box.y + (handle.y < 0 ? delta.y : 0),
            maxX: box.x + box.w + (handle.x > 0 ? delta.x : 0), maxY: box.y + box.h + (handle.y > 0 ? delta.y : 0),
          }, p, { x: edges(handle.x), y: edges(handle.y) });
          delta = { x: delta.x + snap.dx, y: delta.y + snap.dy };
        }
        const to = resizeBox(box, handle, delta, { lockAspect, fromCenter: p.alt });
        this.replace(originals, (el) => resizeElement(el, box, to, handle));
        return;
      }
      case 'rotating': {
        let angle = Math.atan2(p.world.y - state.origin.y, p.world.x - state.origin.x) - state.start;
        if (p.shift) {
          const base = state.originals.length === 1 ? state.originals[0].rotation : 0;
          angle = Math.round((base + angle) / ROTATE_STEP) * ROTATE_STEP - base;
        }
        this.replace(state.originals, (el) => rotateElement(el, state.origin, angle));
        return;
      }
      case 'reshaping': {
        const c = worldCurve(state.original);
        const at = engine.snap(p.world);
        let next = c;
        if (state.part === 'start') next = { ...c, a: p.shift ? snapAngle(c.b, p.world) : at };
        else if (state.part === 'end') next = { ...c, b: p.shift ? snapAngle(c.a, p.world) : at };
        else {
          const bend = bendThrough(c.a, c.b, p.world);
          // Near-straight curves settle into straight lines.
          next = { ...c, bend: Math.abs(bend) * engine.camera.zoom < 6 ? 0 : bend };
        }
        engine.scene.apply([[state.original.id, { ...state.original, ...lineGeometry(next) }]]);
        return engine.changed();
      }
      case 'marquee': {
        const r = {
          minX: Math.min(state.from.x, p.world.x), minY: Math.min(state.from.y, p.world.y),
          maxX: Math.max(state.from.x, p.world.x), maxY: Math.max(state.from.y, p.world.y),
        };
        this.marquee = r;
        const hits = engine.scene.query(r).filter((el) => !el.locked && elementInMarquee(el, r)).map((el) => el.id);
        engine.selectWithGroups([...state.base, ...hits]);
        engine.renderer?.schedule();
      }
    }
  }

  up(): void {
    const { state } = this;
    this.state = IDLE;
    this.marquee = null;
    this.guides = [];
    this.engine.commit();
    if (state.name === 'pressing') state.onClick();
    this.engine.changed();
  }

  cancel(): void {
    this.state = IDLE;
    this.marquee = null;
    this.guides = [];
    this.engine.rollback();
    this.engine.changed();
  }

  private press(from: PointerInput, onClick: () => void): void {
    this.state = { name: 'pressing', from, onClick };
  }

  private startMoving(from: PointerInput): void {
    const { engine } = this;
    let originals = withContents(engine.scene, engine.unlocked());
    if (originals.length === 0) return void (this.state = IDLE);
    engine.begin(from.alt ? 'Duplicate' : 'Move');
    if (from.alt) {
      originals = cloneElements(originals, 0, 0, engine.nextZ());
      engine.add(originals);
      engine.setSelection(originals.map((el) => el.id));
    }
    this.state = { name: 'moving', from: from.world, originals };
    this.collectNeighbours(originals);
  }

  private collectNeighbours(moving: readonly InkElement[]): void {
    const { scene, camera, options } = this.engine;
    const own = new Set(moving.map((el) => el.id));
    // Ink and lines are too irregular to be useful alignment targets.
    this.neighbours = !options.smartGuides || options.snapToGrid ? [] : scene.query(camera.visible())
      .filter((el) => !own.has(el.id) && el.type !== 'stroke' && el.type !== 'line').slice(-300).map(elementBounds);
  }

  /** Snaps to neighbours unless Ctrl/Cmd is held, and records the guides to draw. */
  private guide(box: Bounds, p: PointerInput, edges?: { x: SnapEdges; y: SnapEdges }): { dx: number; dy: number } {
    const snap = this.neighbours.length === 0 || p.mod ? { dx: 0, dy: 0, guides: [] } : snapBounds(box, this.neighbours, 6 / this.engine.camera.zoom, edges);
    this.guides = snap.guides;
    return snap;
  }

  private replace(originals: readonly InkElement[], map: (el: InkElement) => InkElement): void {
    this.engine.scene.apply(originals.map((el) => [el.id, map(el)] as const));
  }

  private doubleClick(p: PointerInput, hit: InkElement | null): void {
    const { engine } = this;
    const target = hit ?? this.shapeAround(p.world);
    // Editing starts on release: the press itself still moves focus to the canvas.
    if (!target) return this.press(p, () => (engine.toolById('text') as TextTool).createAt(p.world));
    // Also reaches a single member inside a group.
    engine.setSelection([target.id]);
    this.press(p, () => engine.startEditing(target.id));
  }

  /** Topmost shape whose interior contains the point, even when it has no fill. */
  private shapeAround(p: Vec): InkElement | null {
    return this.engine.scene.query({ minX: p.x, minY: p.y, maxX: p.x, maxY: p.y })
      .findLast((el) => el.type === 'shape' && !el.locked && pointInPolygon(p, elementOutline(el).points)) ?? null;
  }

  /** Whether the pointer is within the selection frame. */
  private insideSelection(p: PointerInput): boolean {
    const selected = this.engine.selected();
    const box = selectionBox(selected);
    if (!box || (selected.length === 1 && selected[0].type === 'line')) return false;
    const local = rotateAbout(p.world, boxCenter(box), -box.rotation);
    return containsPoint(expand(boxBounds({ ...box, rotation: 0 }), SELECTION_PADDING / this.engine.camera.zoom), local);
  }

  private targetAt(p: PointerInput): Target | null {
    const { engine } = this;
    const selected = engine.selected();
    const box = selectionBox(selected);
    if (!box || engine.editingId || selected.some((el) => el.locked)) return null;
    const reach = p.pointerType === 'touch' ? 20 : 9;
    const near = (at: Vec): boolean => dist(at, p.screen) <= reach;
    const only = selected.length === 1 ? selected[0] : null;
    if (only?.type === 'line') {
      const c = worldCurve(only);
      const parts: [LinePart, Vec][] = [['start', c.a], ['end', c.b], ['bend', curveMid(c)]];
      const part = parts.find(([, at]) => near(engine.camera.toScreen(at)))?.[0];
      return part ? { kind: 'line', part, el: only } : null;
    }
    const positions = handlePositions(box, only ? inkMargin(only) : 0, engine.camera);
    if (near(positions.rotate) && !selected.some((el) => el.type === 'frame')) return { kind: 'rotate' };
    const edges = showsEdgeHandles(box, engine.camera.zoom);
    for (const { handle, at } of positions.resize) {
      const corner = handle.x !== 0 && handle.y !== 0;
      if (!corner && (!edges || (only?.type === 'text' && handle.y !== 0))) continue;
      if (near(at)) return { kind: 'resize', handle };
    }
    return null;
  }
}
