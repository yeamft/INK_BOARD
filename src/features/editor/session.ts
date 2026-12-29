import type { QueryClient } from '@tanstack/react-query';
import { Engine } from '@/engine/engine';
import { HandwritingConverter } from '@/features/handwriting/converter';
import { prepareReader, readLine, ReaderMissingError } from '@/features/handwriting/reader';
import { readNote } from '@/features/handwriting/structure';
import { Autosave, recover } from '@/services/autosave';
import { assetsOf, type AssetRepository, type BoardAssets, type BoardRepository, type EditorMeta, type WorkspaceRepository } from '@/services/board-repository';
import type { Merged } from '@/services/cloud/sync-store';
import { onThemeChange, resolveTheme } from '@/services/theme';
import { INITIAL_EDITOR, useEditor } from '@/stores/editor-store';
import { usePreferences } from '@/stores/preferences-store';
import { toast } from '@/stores/toast-store';
import { allows, SCHEMA_VERSION, type Background, type BoardMeta, type InkElement } from '@/types/document';
import type { Emitter } from '@/utils/emitter';

export type EditorRepository = BoardRepository & BoardAssets & Pick<WorkspaceRepository, 'updateBoard'> & {
  getBoard(boardId: string): Promise<BoardMeta | null>;
  readElements(boardId: string, ids: readonly string[]): Promise<InkElement[]>;
};
export interface SessionLinks {
  /** Changes that reached storage from the server or another tab. */
  readonly incoming: Emitter<{ merged: Merged; workspace: void }>;
  /** Looks for a board on the server that this device does not have. */
  fetchMissing(): Promise<void>;
}
export type OpenResult = 'ready' | 'missing' | 'trashed';

/** Connects one engine to storage and to the UI stores for one open board. */
export class EditorSession {
  readonly engine: Engine;
  readonly assets: AssetRepository;
  readonly ready: Promise<OpenResult>;
  private readonly autosave: Autosave;
  private readonly cleanups: (() => void)[] = [];
  // Held here rather than read from the store, which the next board resets.
  private name = INITIAL_EDITOR.boardName;
  private background: Background = INITIAL_EDITOR.background;
  private loaded = false;
  private disposed = false;
  /** When the content last changed; looking around does not count. */
  private updatedAt = 0;
  /** Name or background changed here and is not saved yet. */
  private metaEdited = false;
  private readonly arrived = new Set<string>();
  private applyingRemote = false;
  private moved = false;

  constructor(private readonly repository: EditorRepository, private readonly queries: QueryClient, readonly boardId: string, private readonly links: SessionLinks | null = null) {
    useEditor.setState(INITIAL_EDITOR, true);
    this.assets = assetsOf(repository, boardId);
    this.engine = new Engine({ load: (id) => this.assets.getAsset(id) });
    this.autosave = new Autosave(repository, { boardId, element: (id) => this.engine.scene.get(id), meta: () => this.meta() }, (saveStatus) => {
      if (!this.disposed) useEditor.setState({ saveStatus });
      if (saveStatus === 'saved') this.metaEdited = false;
      if (saveStatus === 'saved') void this.queries.invalidateQueries({ queryKey: ['boards'] });
    });
    this.bindEngine();
    this.bindPreferences();
    this.bindLifecycle();
    this.bindIncoming();
    this.bindHandwriting();
    this.ready = this.load();
  }

  dispose(): void {
    this.disposed = true;
    if (this.loaded) {
      this.autosave.journal();
      void this.autosave.flush();
    }
    for (const cleanup of this.cleanups) cleanup();
    this.engine.assets.dispose();
  }

  save(): Promise<void> {
    this.engine.stopEditing();
    return this.autosave.flush();
  }

  rename(name: string): void {
    if (this.engine.readOnly) return;
    this.name = name.trim().slice(0, 120) || 'Untitled board';
    useEditor.setState({ boardName: this.name });
    this.touched();
    this.metaEdited = true;
    this.autosave.touchMeta();
  }

  setBackground(background: Background): void {
    if (this.engine.readOnly) return;
    this.background = background;
    useEditor.setState({ background });
    this.engine.setBackground(background);
    this.touched();
    this.metaEdited = true;
    this.autosave.touchMeta();
  }

  async toggleFavorite(): Promise<void> {
    const favorite = !useEditor.getState().favorite;
    useEditor.setState({ favorite });
    await this.repository.updateBoard(this.boardId, { favorite });
    await this.queries.invalidateQueries({ queryKey: ['boards'] });
  }

  /** Later than anything seen so far, even if this device's clock is behind. */
  private touched(): void {
    this.updatedAt = Math.max(Date.now(), this.updatedAt + 1);
  }

  private meta(): EditorMeta {
    return { name: this.name, schemaVersion: SCHEMA_VERSION, updatedAt: this.updatedAt, background: this.background, camera: this.engine.camera.current };
  }

  private async load(): Promise<OpenResult> {
    let board = await recover(this.repository, this.boardId);
    if (!board && this.links) {
      await this.links.fetchMissing();
      board = await this.repository.load(this.boardId);
    }
    if (!board) return 'missing';
    if (board.meta.deletedAt !== null) return 'trashed';
    if (this.disposed) return 'ready';
    this.name = board.meta.name;
    this.background = board.meta.background;
    this.updatedAt = board.meta.updatedAt;
    useEditor.setState({ boardName: this.name, background: this.background, favorite: board.meta.favorite, role: board.meta.role });
    this.engine.readOnly = !allows(board.meta.role, 'editor');
    // A crash while typing can leave an empty text box behind.
    this.engine.load(board.elements.filter((el) => el.type !== 'text' || el.text.trim() !== ''), board.meta.camera);
    if (!board.meta.camera && board.elements.length > 0) this.engine.fitOnOpen();
    this.loaded = true;
    this.sync();
    void this.repository.updateBoard(this.boardId, { lastOpenedAt: Date.now() });
    return 'ready';
  }

  private sync(): void {
    const { engine } = this;
    useEditor.setState({
      tool: engine.tool, selected: engine.selected(), editingId: engine.editingId, busy: engine.interacting, version: engine.scene.version,
      canUndo: engine.history.canUndo, canRedo: engine.history.canRedo, isEmpty: engine.scene.size === 0,
    });
  }

  private bindEngine(): void {
    const { engine } = this;
    this.cleanups.push(
      engine.events.on('state', () => {
        this.sync();
        if (this.arrived.size > 0) void this.showArrived();
      }),
      engine.events.on('change', (changes) => {
        // Drags change elements every frame; React hears about it when they end.
        if (!engine.interacting) this.sync();
        if (!this.loaded || this.applyingRemote) return;
        this.touched();
        this.autosave.touch(changes.map((c) => c.id));
      }),
      engine.events.on('camera', (camera) => {
        if (useEditor.getState().zoom !== camera.zoom) useEditor.setState({ zoom: camera.zoom });
        if (this.loaded) {
          this.moved = true;
          this.autosave.touchMeta(true);
        }
      }),
      engine.events.on('contextmenu', (menuAt) => useEditor.setState({ menuAt })),
      engine.events.on('region', (exportRegion) => useEditor.setState({ exportRegion, dialog: 'export' })),
      engine.events.on('stylus', () => {
        if (usePreferences.getState().penOnly) return;
        usePreferences.getState().set({ penOnly: true });
        toast('Stylus detected. Your pen writes and your fingers move the board. Change this in the menu.');
      }),
    );
  }

  private bindIncoming(): void {
    if (!this.links) return;
    const { incoming } = this.links;
    this.cleanups.push(
      incoming.on('merged', ({ boardId, ids }) => {
        if (boardId !== this.boardId || !this.loaded) return;
        for (const id of ids) this.arrived.add(id);
        void this.showArrivedMeta();
        void this.showArrived();
      }),
      incoming.on('workspace', () => this.loaded && void this.showArrivedMeta()),
    );
  }

  private bindHandwriting(): void {
    const enabled = (): boolean => usePreferences.getState().handwritingToText;
    const failed = (error: unknown): void => {
      if (this.disposed || !enabled()) return;
      console.error('InkFlow could not read the handwriting', error);
      const missing = error instanceof ReaderMissingError;
      if (missing) usePreferences.getState().set({ handwritingToText: false });
      toast(missing ? error.message : 'Your handwriting could not be read, so it was kept as ink.', { tone: 'danger' });
    };
    const prepare = (): void => { if (enabled()) prepareReader().catch(failed); };
    prepare();
    const converter = new HandwritingConverter(this.engine, { enabled, recognize: (strokes) => readNote(strokes, readLine), failed });
    this.cleanups.push(() => converter.dispose(), usePreferences.subscribe((now, before) => {
      if (now.handwritingToText !== before.handwritingToText) prepare();
    }));
  }

  private async showArrivedMeta(): Promise<void> {
    const board = await this.repository.getBoard(this.boardId);
    if (this.disposed) return;
    if (!board || board.deletedAt !== null) {
      this.loaded = false;
      this.autosave.discard();
      useEditor.setState({ gone: true });
      return;
    }
    this.updatedAt = Math.max(this.updatedAt, board.updatedAt);
    this.engine.readOnly = !allows(board.role, 'editor');
    useEditor.setState({ role: board.role, favorite: board.favorite });
    if (this.metaEdited) return;
    this.name = board.name;
    useEditor.setState({ boardName: board.name, background: board.background });
    if (board.background !== this.background) this.engine.setBackground(board.background);
    this.background = board.background;
  }

  /** Brings elements changed elsewhere onto the canvas, but never under someone's pen. */
  private async showArrived(): Promise<void> {
    const { engine, arrived } = this;
    const busy = (): boolean => engine.interacting || engine.editingId !== null;
    if (busy()) return; // The next state change tries again.
    const ids = [...arrived];
    arrived.clear();
    const before = new Map(ids.map((id) => [id, engine.scene.get(id)]));
    const stored = new Map((await this.repository.readElements(this.boardId, ids)).map((el) => [el.id, el]));
    if (this.disposed) return;
    if (busy()) return ids.forEach((id) => arrived.add(id));
    const wasEmpty = engine.scene.size === 0;
    const updates = ids
      // Edited here in the meantime: that edit is newer and will be sent.
      .filter((id) => !this.autosave.isPending(id) && engine.scene.get(id) === before.get(id))
      .map((id) => [id, stored.get(id) ?? null] as const);
    this.applyingRemote = true;
    engine.applyRemote(updates);
    this.applyingRemote = false;
    engine.assets.retry();
    if (wasEmpty && updates.length > 0 && !this.moved) engine.fitOnOpen();
  }

  private bindPreferences(): void {
    const apply = (): void => {
      const { styles, snapToGrid, smartGuides, penOnly } = usePreferences.getState();
      const theme = resolveTheme();
      if (theme !== this.engine.themeName) this.engine.setTheme(theme);
      this.engine.options = { snapToGrid, smartGuides, penOnly };
      this.engine.setStyles(styles);
    };
    apply();
    this.cleanups.push(onThemeChange(apply));
  }

  private bindLifecycle(): void {
    const onHide = (): void => {
      if (this.loaded) this.autosave.journal();
    };
    const onVisibility = (): void => {
      if (document.visibilityState === 'hidden' && this.loaded) void this.autosave.flush();
    };
    // Ctrl+wheel over a toolbar would otherwise zoom the whole page.
    const onWheel = (e: WheelEvent): void => {
      if (e.ctrlKey) e.preventDefault();
    };
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('wheel', onWheel, { passive: false });
    this.cleanups.push(() => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('wheel', onWheel);
    });
  }
}
