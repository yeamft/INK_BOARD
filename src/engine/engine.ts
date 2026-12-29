import type { Background, CameraState, Color, FrameElement, InkElement, StrokeElement } from '@/types/document';
import { DEFAULT_STYLES, type ToolId, type ToolStyles } from '@/types/tools';
import { Emitter } from '@/utils/emitter';
import { AssetCache, type AssetSource } from './assets';
import { Camera } from './camera/camera';
import { EditCommand, type Edit } from './commands/command';
import { align, distribute, flip, type Alignment, type Axis } from './commands/arrange';
import { cloneElements, expandGroups, group, reorder, reorderAbove, ungroup, type Reorder, type Updates } from './commands/element-ops';
import { withContents } from './commands/frames';
import { boxCenter, containsPoint, intersects, type Bounds, type Box } from './geometry/bounds';
import { elementBounds, inkMargin, selectionBox, visualBounds } from './geometry/element-geometry';
import { hitElement } from './geometry/hit-test';
import { shapeHeightForText } from './geometry/shapes';
import { resizeElement, rotateElement, translateElement } from './geometry/transform';
import { rotate, type Vec } from './geometry/vec';
import { History } from './history/history';
import { InputController } from './input/input-controller';
import { gridStep, GRID_SIZE } from './renderer/draw-background';
import { FRAME_TITLE_HEIGHT, type OverlayModel } from './renderer/draw-overlay';
import { Renderer } from './renderer/renderer';
import { contrastInk, type ThemeName } from './renderer/theme';
import { Scene, type ElementChange } from './scene';
import { fitText, placedText, resetTextLayouts } from './text/layout';
import { createTools } from './tools/create-tools';
import type { LassoTool, RegionTool } from './tools/region-tools';
import type { SelectTool } from './tools/select-tool';
import type { Tool } from './tools/tool';

export interface EngineOptions {
  snapToGrid: boolean;
  /** Alignment and equal-spacing guides while moving and resizing. */
  smartGuides: boolean;
  /** Stylus writes, fingers navigate. */
  penOnly: boolean;
}

export interface EngineEvents {
  /** Tool, selection, history, editing or interaction state changed. */
  state: void;
  camera: CameraState;
  change: readonly ElementChange[];
  /** A stylus touched the canvas for the first time this session. */
  stylus: void;
  contextmenu: Vec;
  /** The region tool picked an area. */
  region: Bounds;
  /** The pen finished a stroke on this device. */
  drawn: StrokeElement;
}

/**
 * Framework-agnostic whiteboard engine. The UI drives it through methods and
 * listens to its events; it never imports React or a store.
 */
export class Engine {
  readonly events = new Emitter<EngineEvents>();
  readonly scene = new Scene();
  readonly camera = new Camera(() => {
    this.renderer?.schedule();
    this.events.emit('camera', this.camera.current);
  });
  readonly history = new History(() => this.changed());
  styles: ToolStyles = DEFAULT_STYLES;
  options: EngineOptions = { snapToGrid: false, smartGuides: true, penOnly: false };
  renderer: Renderer | null = null;

  private readonly tools: Record<ToolId, Tool>;
  private input: InputController | null = null;
  private host: HTMLElement | null = null;
  private toolId: ToolId = 'pen';
  private selectedIds: ReadonlySet<string> = new Set();
  private selectedCache: readonly InkElement[] | null = null;
  private live: InkElement | null = null;
  private editing: string | null = null;
  private busy = false;
  private transaction: { label: string; before: Map<string, InkElement | null>; selection: readonly string[] } | null = null;
  private flight = 0;

  readonly assets: AssetCache;

  constructor(assetSource: AssetSource = { load: async () => null }) {
    this.assets = new AssetCache(assetSource, () => this.renderer?.invalidateAll());
    this.tools = createTools(this);
    this.scene.events.on('change', (changes) => this.onSceneChange(changes));
  }

  // ---- lifecycle -----------------------------------------------------------

  attach(host: HTMLElement): () => void {
    this.host = host;
    this.renderer = new Renderer(host, {
      scene: this.scene, camera: this.camera, liveElement: () => this.live, overlay: () => this.overlay(),
      image: (id) => this.assets.get(id),
    });
    this.input = new InputController(this, host);
    const measure = (): void => {
      const { width, height } = host.getBoundingClientRect();
      this.camera.viewport = { width, height };
      this.renderer?.resize(width, height, window.devicePixelRatio || 1);
      this.fitPending();
      this.events.emit('camera', this.camera.current);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    measure();
    const onFonts = (): void => {
      resetTextLayouts();
      this.renderer?.invalidateAll();
    };
    document.fonts?.addEventListener('loadingdone', onFonts);
    this.refreshCursor();
    return () => {
      this.stopEditing();
      this.cancelGesture();
      observer.disconnect();
      document.fonts?.removeEventListener('loadingdone', onFonts);
      this.input?.destroy();
      this.renderer?.destroy();
      this.renderer = null;
      this.input = null;
      this.host = null;
    };
  }

  focus(): void {
    this.host?.focus({ preventScroll: true });
  }

  /** Replaces the board without creating history, e.g. after loading. */
  private fitWaiting = false;

  load(elements: readonly InkElement[], camera: CameraState | null): void {
    this.scene.apply([...this.scene.all().map((el) => [el.id, null] as const), ...elements.map((el) => [el.id, el] as const)]);
    this.setSelection([]);
    this.history.clear();
    if (camera) this.camera.set(camera);
  }

  // ---- state ---------------------------------------------------------------

  get tool(): ToolId { return this.toolId; }
  get activeTool(): Tool { return this.tools[this.toolId]; }
  get selection(): ReadonlySet<string> { return this.selectedIds; }
  get editingId(): string | null { return this.editing; }
  get interacting(): boolean { return this.busy; }

  toolById(id: ToolId): Tool {
    return this.tools[id];
  }

  /** Selected elements, back to front. */
  selected(): readonly InkElement[] {
    return (this.selectedCache ??= this.selectedIds.size === 0 ? []
      : this.selectedIds.size === 1 ? [...this.selectedIds].flatMap((id) => this.scene.get(id) ?? [])
      : this.scene.all().filter((el) => this.selectedIds.has(el.id)));
  }

  /** Viewers can look around and pick export areas; nothing they do changes the board. */
  get readOnly(): boolean { return this.locked; }
  set readOnly(on: boolean) {
    if (on === this.locked) return;
    if (on) this.stopEditing();
    this.locked = on;
    if (on) this.setTool('hand');
    this.changed();
  }
  private locked = false;

  setTool(requested: ToolId): void {
    const id = this.locked && requested !== 'region' ? 'hand' : requested;
    this.stopEditing();
    this.cancelGesture();
    this.toolId = id;
    if (id !== 'select' && id !== 'lasso') this.setSelection([]);
    this.refreshCursor();
    this.changed();
  }

  setStyles(styles: ToolStyles): void {
    this.styles = styles;
    this.refreshCursor();
  }

  setTheme(theme: ThemeName): void {
    this.renderer?.setTheme(theme);
    this.themeName = theme;
    this.refreshCursor();
  }
  themeName: ThemeName = 'light';

  setBackground(background: Background): void {
    this.renderer?.setBackground(background);
  }

  setSelection(ids: Iterable<string>): void {
    const next = new Set<string>();
    for (const id of ids) if (this.scene.has(id)) next.add(id);
    if (next.size === this.selectedIds.size && [...next].every((id) => this.selectedIds.has(id))) return;
    this.selectedIds = next;
    this.selectedCache = null;
    this.changed();
  }

  setLive(el: InkElement | null): void {
    this.live = el;
    this.renderer?.invalidateLive();
  }

  setBusy(busy: boolean): void {
    if (busy === this.busy) return;
    this.busy = busy;
    this.changed();
  }

  refreshCursor(override?: string): void {
    if (this.host) this.host.style.cursor = override ?? this.input?.cursor() ?? this.activeTool.cursor();
  }

  /** Repaints selection chrome and notifies the UI. */
  changed(): void {
    this.renderer?.schedule();
    this.events.emit('state', undefined);
  }

  /** Shows changes made elsewhere. They are not part of this person's history. */
  applyRemote(updates: Updates): void {
    this.scene.apply(updates);
  }

  // ---- transactions --------------------------------------------------------

  /** Starts collecting edits into a single undoable step. */
  begin(label: string): void {
    this.commit();
    this.transaction = { label, before: new Map(), selection: [...this.selectedIds] };
  }

  commit(mergeKey: string | null = null): void {
    const tx = this.transaction;
    if (!tx) return;
    this.transaction = null;
    const edits = new Map<string, Edit>();
    for (const [id, before] of tx.before) {
      const after = this.scene.get(id) ?? null;
      if (before !== after) edits.set(id, { before, after });
    }
    if (edits.size > 0) this.history.push(new EditCommand(this, tx.label, edits, tx.selection, [...this.selectedIds], mergeKey));
  }

  /** Abandons the open transaction and restores what it touched. */
  rollback(): void {
    const tx = this.transaction;
    if (!tx) return;
    this.transaction = null;
    this.scene.apply([...tx.before]);
    this.setSelection(tx.selection);
  }

  run(label: string, action: () => void, mergeKey: string | null = null): void {
    if (this.locked) return;
    this.stopEditing();
    this.cancelGesture();
    this.begin(label);
    action();
    this.commit(mergeKey);
  }

  undo(): void {
    if (this.editing) this.stopEditing();
    else if (this.busy) return this.cancelGesture();
    this.history.undo();
  }

  redo(): void {
    this.stopEditing();
    this.cancelGesture();
    this.history.redo();
  }

  /** Aborts a pointer gesture in progress. */
  cancelGesture(): void {
    this.input?.cancelGesture();
  }

  /** Escape: leave the innermost active state. */
  cancel(): void {
    if (this.editing) this.stopEditing();
    else if (this.busy) this.cancelGesture();
    else if (this.selectedIds.size > 0) this.setSelection([]);
    else if (this.toolId !== 'select') this.setTool('select');
  }

  // ---- element operations --------------------------------------------------

  /**
   * Adaptive ink follows the theme, but a frame with a fixed fill (a PDF page,
   * say) does not. Ink that starts on one is fixed to a readable color.
   */
  inkAt(p: Vec, color: Color): Color {
    if (color !== 'auto') return color;
    const frame = this.scene.frames().findLast((f) => containsPoint(elementBounds(f), p));
    return frame?.fill.startsWith('#') ? contrastInk(frame.fill) : color;
  }

  nextZ(): number {
    return Math.floor(this.scene.topZ()) + 1;
  }

  add(elements: readonly InkElement[]): void {
    this.scene.apply(elements.map((el) => [el.id, el] as const));
  }

  private applyToSelection(label: string, compute: (els: readonly InkElement[]) => Updates, mergeKey: string | null = null): void {
    const els = this.unlocked();
    if (els.length > 0) this.run(label, () => this.scene.apply(compute(els)), mergeKey);
  }

  /** The part of the selection that may be edited. */
  unlocked(): readonly InkElement[] {
    return this.selected().filter((el) => !el.locked);
  }

  /** The selection plus everything inside selected frames. */
  selectedWithContents(): readonly InkElement[] {
    return withContents(this.scene, this.selected());
  }

  /** Rapid calls with the same `mergeKey` (slider drags) collapse into one undo step. */
  updateSelection(label: string, update: (el: InkElement) => InkElement, mergeKey: string | null = null): void {
    this.applyToSelection(label, (els) => els.map((el) => [el.id, update(el)]), mergeKey);
  }

  deleteSelection(): void {
    this.applyToSelection('Delete', (els) => withContents(this.scene, els).map((el) => [el.id, null]));
  }

  /** Removes frames but leaves what was inside them. */
  dissolveFrames(): void {
    this.applyToSelection('Remove frame', (els) => els.filter((el) => el.type === 'frame').map((el) => [el.id, null]));
  }

  alignSelection(to: Alignment): void {
    this.applyToSelection('Align', (els) => this.carryContents(els, align(els, to)));
  }

  distributeSelection(axis: Axis): void {
    this.applyToSelection('Distribute', (els) => this.carryContents(els, distribute(els, axis)));
  }

  flipSelection(axis: Axis): void {
    this.applyToSelection('Flip', (els) => flip(els.filter((el) => el.type !== 'frame'), axis));
  }

  /** Moves the contents of frames along with updates that shifted the frames. */
  private carryContents(els: readonly InkElement[], updates: Updates): Updates {
    const own = new Set(els.map((el) => el.id));
    const extra: [string, InkElement][] = [];
    for (const [id, after] of updates) {
      const before = this.scene.get(id);
      if (before?.type !== 'frame' || !after) continue;
      for (const child of withContents(this.scene, [before])) {
        if (!own.has(child.id)) extra.push([child.id, translateElement(child, after.x - before.x, after.y - before.y)]);
        own.add(child.id);
      }
    }
    return [...updates, ...extra];
  }

  /** Locking and hiding apply to explicit ids so the layers panel can use them. */
  setFlags(ids: Iterable<string>, flags: Partial<Pick<InkElement, 'locked' | 'hidden'>>): void {
    const els = [...ids].flatMap((id) => this.scene.get(id) ?? []);
    this.run('Change layer', () => this.scene.apply(els.map((el) => [el.id, { ...el, ...flags }])));
    if (flags.hidden) this.setSelection([...this.selectedIds].filter((id) => !this.scene.get(id)?.hidden));
  }

  renameElement(id: string, name: string): void {
    const el = this.scene.get(id);
    if (!el || !('name' in el) || !name.trim() || el.name === name.trim()) return;
    this.run('Rename', () => this.scene.apply([[id, { ...el, name: name.trim() }]]));
  }

  moveLayers(ids: ReadonlySet<string>, aboveId: string | null): void {
    this.run('Reorder', () => this.scene.apply(reorderAbove(this.scene, ids, aboveId)));
  }

  /** Types exact geometry for the selection's box; omitted fields stay as they are. */
  setSelectionBox(patch: Partial<Box>): void {
    const els = this.unlocked();
    const from = selectionBox(els);
    if (!from) return;
    const to = { ...from, ...patch };
    const [sx, sy] = [from.w > 0 ? Math.max(1, to.w) / from.w : 1, from.h > 0 ? Math.max(1, to.h) / from.h : 1];
    this.applyToSelection('Edit geometry', () => {
      if (sx === 1 && sy === 1 && to.rotation === from.rotation) {
        return withContents(this.scene, els).map((el) => [el.id, translateElement(el, to.x - from.x, to.y - from.y)]);
      }
      const center = { x: to.x + (from.w * sx) / 2, y: to.y + (from.h * sy) / 2 };
      const handle = { x: sx === 1 ? 0 : 1, y: sy === 1 ? 0 : 1 } as const;
      return els.map((el) => {
        const next = sx === 1 && sy === 1 ? el : resizeElement(el, from, { sx, sy, center }, handle);
        return [el.id, to.rotation === from.rotation ? next : rotateElement(next, boxCenter(to), to.rotation - from.rotation)];
      });
    });
  }

  nudge(dx: number, dy: number): void {
    this.applyToSelection('Move', (els) => withContents(this.scene, els).map((el) => [el.id, translateElement(el, dx, dy)]), 'nudge');
  }

  reorderSelection(mode: Reorder): void {
    this.applyToSelection('Reorder', () => reorder(this.scene, this.selectedIds, mode));
  }

  groupSelection(): void {
    if (this.selectedIds.size > 1) this.applyToSelection('Group', group);
  }

  ungroupSelection(): void {
    this.applyToSelection('Ungroup', ungroup);
  }

  duplicateSelection(): void {
    const offset = 24 / this.camera.zoom;
    this.insert(this.selectedWithContents(), offset, offset, 'Duplicate');
  }

  /** Inserts copies of `elements` and selects them. */
  insert(elements: readonly InkElement[], dx: number, dy: number, label: string): void {
    if (elements.length === 0) return;
    const copies = cloneElements(elements.map((el) => (el.hidden ? { ...el, hidden: false } : el)), dx, dy, this.nextZ());
    if (this.toolId !== 'select') this.setTool('select');
    this.run(label, () => {
      this.add(copies);
      const loose = copies.filter((el) => !el.locked);
      this.setSelection((loose.length > 0 ? loose : copies).map((el) => el.id));
    });
  }

  replaceAll(elements: readonly InkElement[], label: string): void {
    this.run(label, () => this.scene.apply([
      ...this.scene.all().map((el) => [el.id, null] as const),
      ...elements.map((el) => [el.id, el] as const),
    ]));
  }

  selectAll(): void {
    if (this.toolId !== 'select') this.setTool('select');
    this.stopEditing();
    this.setSelection(this.scene.visible().filter((el) => !el.locked).map((el) => el.id));
  }

  selectWithGroups(ids: Iterable<string>): void {
    this.setSelection(expandGroups(this.scene, ids));
  }

  /** Topmost element under a world point; `radius` is in screen pixels. */
  hit(p: Vec, radius: number, includeLocked = false): InkElement | null {
    const title = this.frameTitleAt(p);
    if (title && (includeLocked || !title.locked)) return title;
    const r = radius / this.camera.zoom;
    const near = this.scene.query({ minX: p.x - r, minY: p.y - r, maxX: p.x + r, maxY: p.y + r });
    return near.findLast((el) => (includeLocked || !el.locked) && hitElement(el, p, r)) ?? null;
  }

  private visibleFrames(): FrameElement[] {
    const { zoom } = this.camera;
    const view = this.camera.visible();
    const area = { ...view, maxY: view.maxY + FRAME_TITLE_HEIGHT / zoom };
    return this.scene.frames().filter((f) => intersects(elementBounds(f), area));
  }

  private frameTitleAt(p: Vec): FrameElement | null {
    const height = FRAME_TITLE_HEIGHT / this.camera.zoom;
    return this.visibleFrames().findLast((f) => p.x >= f.x && p.x <= f.x + f.w && p.y < f.y && p.y > f.y - height) ?? null;
  }

  // ---- text editing --------------------------------------------------------

  startEditing(id: string): void {
    const el = this.scene.get(id);
    if (!el || !('text' in el) || el.locked || this.locked) return;
    if (this.editing) this.stopEditing();
    // New elements arrive with their creation transaction still open.
    if (!this.transaction) this.begin('Edit text');
    this.editing = id;
    this.renderer?.setEditing(id);
    this.setSelection([id]);
    this.changed();
  }

  setText(text: string): void {
    const el = this.editing ? this.scene.get(this.editing) : undefined;
    if (!el || !('text' in el) || el.text === text) return;
    let next: InkElement = { ...el, text };
    if (next.type === 'text') next = fitText(next);
    if (next.type === 'shape') {
      const h = Math.max(next.h, shapeHeightForText(next.shape, placedText(next).height));
      const shift = rotate({ x: 0, y: (h - next.h) / 2 }, next.rotation);
      next = { ...next, h, x: next.x + shift.x, y: next.y + shift.y - (h - next.h) / 2 };
    }
    this.scene.apply([[el.id, next]]);
    this.changed();
  }

  stopEditing(): void {
    if (!this.editing) return;
    const el = this.scene.get(this.editing);
    this.editing = null;
    this.renderer?.setEditing(null);
    if (el?.type === 'text' && el.text.trim() === '') this.scene.apply([[el.id, null]]);
    this.commit();
    this.changed();
  }

  // ---- camera --------------------------------------------------------------

  /** Eases to a camera state; any direct input interrupts it. */
  flyTo(target: CameraState): void {
    this.stopFlight();
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return this.camera.set(target);
    const from = this.camera.current;
    const { width, height } = this.camera.viewport;
    const mid = (c: CameraState): Vec => ({ x: c.x + width / 2 / c.zoom, y: c.y + height / 2 / c.zoom });
    const [a, b] = [mid(from), mid(target)];
    const start = performance.now();
    const step = (now: number): void => {
      const t = Math.min(1, Math.max(0, now - start) / 220);
      if (t >= 1) {
        this.flight = 0;
        return this.camera.set(target);
      }
      const e = 1 - (1 - t) ** 3;
      const zoom = from.zoom * (target.zoom / from.zoom) ** e;
      this.camera.set({ x: a.x + (b.x - a.x) * e - width / 2 / zoom, y: a.y + (b.y - a.y) * e - height / 2 / zoom, zoom });
      this.flight = requestAnimationFrame(step);
    };
    this.flight = requestAnimationFrame(step);
  }

  stopFlight(): void {
    cancelAnimationFrame(this.flight);
    this.flight = 0;
  }

  /** Zooms about the viewport centre. */
  zoomTo(zoom: number): void {
    const { width, height } = this.camera.viewport;
    this.flyTo(this.camera.zoomedAt({ x: width / 2, y: height / 2 }, zoom));
  }

  zoomToFit(scope: 'all' | 'selection' = 'all'): void {
    const bounds = visualBounds(scope === 'selection' ? this.selected() : this.scene.visible());
    this.flyTo(bounds ? this.camera.fitting(bounds, 96, scope === 'all' ? 1 : 4)
      : { x: -this.camera.viewport.width / 2, y: -this.camera.viewport.height / 2, zoom: 1 });
  }

  /** Shows the whole board as soon as the canvas has a size. */
  fitOnOpen(): void {
    this.fitWaiting = true;
    this.fitPending();
  }

  private fitPending(): void {
    const bounds = visualBounds(this.scene.visible());
    if (!this.fitWaiting || !this.host) return;
    this.fitWaiting = false;
    if (bounds) this.camera.set(this.camera.fitting(bounds, 96, 1));
  }

  snap(p: Vec): Vec {
    if (!this.options.snapToGrid) return p;
    const step = Math.min(GRID_SIZE, gridStep(this.camera.zoom));
    return { x: Math.round(p.x / step) * step, y: Math.round(p.y / step) * step };
  }

  // ---- overlay -------------------------------------------------------------

  /** World-space bounds of the current selection including ink thickness. */
  selectionBounds(): Bounds | null {
    return visualBounds(this.selected());
  }

  private overlay(): OverlayModel {
    const selected = this.selected();
    const select = this.tools.select as SelectTool;
    const active = this.toolId === 'select';
    const locked = selected.some((el) => el.locked);
    return {
      selected,
      box: selectionBox(selected),
      margin: selected.length === 1 ? inkMargin(selected[0]) : 0,
      handles: active && !this.editing && !select.moving && !locked,
      rotatable: !selected.some((el) => el.type === 'frame'),
      hovered: active && !this.busy ? select.hovered() : null,
      marquee: active ? select.marquee : (this.tools.region as RegionTool).region,
      lasso: (this.tools.lasso as LassoTool).path,
      guides: active ? select.guides : [],
      frames: this.visibleFrames(),
    };
  }

  private onSceneChange(changes: readonly ElementChange[]): void {
    if (this.transaction) {
      const { before } = this.transaction;
      for (const change of changes) if (!before.has(change.id)) before.set(change.id, change.before);
    }
    this.selectedCache = null;
    if (changes.some((c) => c.after === null && this.selectedIds.has(c.id))) this.setSelection(this.selectedIds);
    this.events.emit('change', changes);
  }
}
