import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalSpaceAround, AlignStartHorizontal, AlignStartVertical,
  AlignVerticalSpaceAround, FlipHorizontal2, FlipVertical2, Frame, ImagePlus, LassoSelect, Layers, LockKeyhole, LockKeyholeOpen, SlidersHorizontal, Star,
  ArrowDownToLine, ArrowUpRight, ArrowUpToLine, BoxSelect, ClipboardPaste, Copy, CopyPlus, Download, Eraser, Focus, FolderOpen, Group, History, UserPlus,
  Hand, Highlighter, Keyboard, Maximize, MousePointer2, Moon, MoveDown, MoveUp, PenLine, Redo2, Save, Scan, Scissors, Slash, Square,
  StickyNote, Trash2, Type, Undo2, Ungroup, ZoomIn, ZoomOut, Circle, type LucideIcon,
} from 'lucide-react';
import { arrangeUnits, type Alignment } from '@/engine/commands/arrange';
import { openBoardFile } from '@/features/export/board-files';
import { importFiles, pickFiles } from '@/features/import/import-files';
import { account, sync } from '@/services/repository';
import { useEditor, type DialogId } from '@/stores/editor-store';
import { usePreferences, type PanelId } from '@/stores/preferences-store';
import { toast } from '@/stores/toast-store';
import { allows } from '@/types/document';
import type { ToolId } from '@/types/tools';
import { copySelection, pasteFromMenu } from './clipboard';
import type { EditorSession } from './session';

export interface Action {
  readonly id: string;
  readonly label: string;
  readonly section: 'Tools' | 'Edit' | 'Arrange' | 'View' | 'Board';
  readonly icon: LucideIcon;
  /** The first combo is the one shown in the interface. */
  readonly keys?: readonly string[];
  /** Handled by the browser's own event (copy, paste); listed for display only. */
  readonly native?: boolean;
  readonly enabled?: (session: EditorSession) => boolean;
  readonly run: (session: EditorSession) => void;
}

const tool = (id: ToolId, label: string, key: string, icon: LucideIcon): Action =>
  ({ id: `tool.${id}`, label, section: 'Tools', icon, keys: [key], run: (s) => s.engine.setTool(id) });
const openDialog = (dialog: DialogId) => (): void => useEditor.setState({ dialog });
const hasSelection = (s: EditorSession): boolean => s.engine.selection.size > 0;
const canEdit = (s: EditorSession): boolean => s.engine.unlocked().length > 0;
const units = (s: EditorSession): number => arrangeUnits(s.engine.unlocked()).length;
const canFlip = (s: EditorSession): boolean => s.engine.unlocked().some((el) => el.type !== 'frame');

const alignTo = (to: Alignment, label: string, icon: LucideIcon): Action =>
  ({ id: `align.${to}`, label, section: 'Arrange', icon, enabled: (s) => units(s) > 1, run: (s) => s.engine.alignSelection(to) });
const setLocked = (s: EditorSession, locked: boolean): void => s.engine.setFlags(s.engine.selection, { locked });
const togglePanel = (panel: PanelId) => (): void => {
  const { panel: open, set } = usePreferences.getState();
  set({ panel: open === panel ? null : panel });
};
const hasContent = (s: EditorSession): boolean => s.engine.scene.size > 0;

const shape = (id: 'rectangle' | 'ellipse', label: string, key: string, icon: LucideIcon): Action => ({
  id: `shape.${id}`, label, section: 'Tools', icon, keys: [key],
  run: (s) => {
    usePreferences.getState().setStyle('shape', { kind: id });
    s.engine.setTool('shape');
  },
});

/** Every command in the editor. Menus, shortcuts, help and the palette all read this list. */
export const ACTIONS: readonly Action[] = [
  tool('select', 'Select', 'v', MousePointer2),
  tool('lasso', 'Lasso', 'q', LassoSelect),
  tool('hand', 'Hand', 'h', Hand),
  tool('pen', 'Pen', 'p', PenLine),
  tool('highlighter', 'Highlighter', 'm', Highlighter),
  tool('eraser', 'Eraser', 'e', Eraser),
  tool('text', 'Text', 't', Type),
  tool('sticky', 'Sticky note', 'n', StickyNote),
  shape('rectangle', 'Rectangle', 'r', Square),
  shape('ellipse', 'Ellipse', 'o', Circle),
  tool('line', 'Line', 'l', Slash),
  tool('arrow', 'Arrow', 'a', ArrowUpRight),
  tool('frame', 'Frame', 'f', Frame),
  {
    id: 'image', label: 'Add image or PDF…', section: 'Tools', icon: ImagePlus, keys: ['i'],
    run: (s) => pickFiles('image/*,.pdf', (files) => void importFiles(s, files, s.engine.camera.center())),
  },

  { id: 'undo', label: 'Undo', section: 'Edit', icon: Undo2, keys: ['mod+z'], enabled: (s) => s.engine.history.canUndo, run: (s) => s.engine.undo() },
  { id: 'redo', label: 'Redo', section: 'Edit', icon: Redo2, keys: ['mod+shift+z', 'mod+y'], enabled: (s) => s.engine.history.canRedo, run: (s) => s.engine.redo() },
  { id: 'cut', label: 'Cut', section: 'Edit', icon: Scissors, keys: ['mod+x'], native: true, enabled: canEdit, run: (s) => void copySelection(s.engine, true) },
  { id: 'copy', label: 'Copy', section: 'Edit', icon: Copy, keys: ['mod+c'], native: true, enabled: hasSelection, run: (s) => void copySelection(s.engine) },
  { id: 'paste', label: 'Paste', section: 'Edit', icon: ClipboardPaste, keys: ['mod+v'], native: true, run: (s) => void pasteFromMenu(s.engine, s.engine.camera.center()) },
  { id: 'duplicate', label: 'Duplicate', section: 'Edit', icon: CopyPlus, keys: ['mod+d'], enabled: hasSelection, run: (s) => s.engine.duplicateSelection() },
  { id: 'selectAll', label: 'Select all', section: 'Edit', icon: BoxSelect, keys: ['mod+a'], enabled: hasContent, run: (s) => s.engine.selectAll() },
  { id: 'delete', label: 'Delete', section: 'Edit', icon: Trash2, keys: ['delete', 'backspace'], enabled: canEdit, run: (s) => s.engine.deleteSelection() },

  { id: 'group', label: 'Group', section: 'Arrange', icon: Group, keys: ['mod+g'], enabled: (s) => s.engine.unlocked().length > 1, run: (s) => s.engine.groupSelection() },
  { id: 'ungroup', label: 'Ungroup', section: 'Arrange', icon: Ungroup, keys: ['mod+shift+g'], enabled: (s) => s.engine.selected().some((el) => el.groups.length > 0), run: (s) => s.engine.ungroupSelection() },
  { id: 'front', label: 'Bring to front', section: 'Arrange', icon: ArrowUpToLine, keys: ['shift+]'], enabled: hasSelection, run: (s) => s.engine.reorderSelection('front') },
  { id: 'forward', label: 'Bring forward', section: 'Arrange', icon: MoveUp, keys: [']'], enabled: hasSelection, run: (s) => s.engine.reorderSelection('forward') },
  { id: 'backward', label: 'Send backward', section: 'Arrange', icon: MoveDown, keys: ['['], enabled: hasSelection, run: (s) => s.engine.reorderSelection('backward') },
  { id: 'back', label: 'Send to back', section: 'Arrange', icon: ArrowDownToLine, keys: ['shift+['], enabled: hasSelection, run: (s) => s.engine.reorderSelection('back') },
  alignTo('left', 'Align left', AlignStartVertical),
  alignTo('center', 'Align horizontal centers', AlignCenterVertical),
  alignTo('right', 'Align right', AlignEndVertical),
  alignTo('top', 'Align top', AlignStartHorizontal),
  alignTo('middle', 'Align vertical centers', AlignCenterHorizontal),
  alignTo('bottom', 'Align bottom', AlignEndHorizontal),
  { id: 'distribute.h', label: 'Distribute horizontally', section: 'Arrange', icon: AlignHorizontalSpaceAround, enabled: (s) => units(s) > 2, run: (s) => s.engine.distributeSelection('horizontal') },
  { id: 'distribute.v', label: 'Distribute vertically', section: 'Arrange', icon: AlignVerticalSpaceAround, enabled: (s) => units(s) > 2, run: (s) => s.engine.distributeSelection('vertical') },
  { id: 'flip.h', label: 'Flip horizontally', section: 'Arrange', icon: FlipHorizontal2, keys: ['shift+h'], enabled: canFlip, run: (s) => s.engine.flipSelection('horizontal') },
  { id: 'flip.v', label: 'Flip vertically', section: 'Arrange', icon: FlipVertical2, keys: ['shift+v'], enabled: canFlip, run: (s) => s.engine.flipSelection('vertical') },
  { id: 'lock', label: 'Lock', section: 'Arrange', icon: LockKeyhole, keys: ['mod+shift+l'], enabled: canEdit, run: (s) => setLocked(s, true) },
  { id: 'unlock', label: 'Unlock', section: 'Arrange', icon: LockKeyholeOpen, enabled: (s) => s.engine.selected().some((el) => el.locked), run: (s) => setLocked(s, false) },
  { id: 'dissolveFrame', label: 'Remove frame, keep content', section: 'Arrange', icon: Frame, enabled: (s) => s.engine.unlocked().some((el) => el.type === 'frame'), run: (s) => s.engine.dissolveFrames() },

  { id: 'panel.arrange', label: 'Toggle arrange panel', section: 'View', icon: SlidersHorizontal, keys: ['mod+\\'], run: togglePanel('arrange') },
  { id: 'panel.layers', label: 'Toggle layers panel', section: 'View', icon: Layers, keys: ['mod+shift+\\'], run: togglePanel('layers') },
  { id: 'zoomIn', label: 'Zoom in', section: 'View', icon: ZoomIn, keys: ['mod+=', 'mod++', 'mod+shift++'], run: (s) => s.engine.zoomTo(s.engine.camera.zoom * 1.25) },
  { id: 'zoomOut', label: 'Zoom out', section: 'View', icon: ZoomOut, keys: ['mod+-'], run: (s) => s.engine.zoomTo(s.engine.camera.zoom / 1.25) },
  { id: 'zoomReset', label: 'Zoom to 100%', section: 'View', icon: Scan, keys: ['mod+0'], run: (s) => s.engine.zoomTo(1) },
  { id: 'zoomFit', label: 'Zoom to fit', section: 'View', icon: Maximize, keys: ['shift+1'], run: (s) => s.engine.zoomToFit() },
  { id: 'zoomSelection', label: 'Zoom to selection', section: 'View', icon: Focus, keys: ['shift+2'], enabled: hasSelection, run: (s) => s.engine.zoomToFit('selection') },
  { id: 'focusMode', label: 'Toggle focus mode', section: 'View', icon: Focus, keys: ['tab'], run: () => useEditor.setState((s) => ({ focusMode: !s.focusMode })) },
  {
    id: 'theme', label: 'Toggle dark mode', section: 'View', icon: Moon,
    run: (s) => usePreferences.getState().set({ theme: s.engine.themeName === 'dark' ? 'light' : 'dark' }),
  },
  {
    id: 'fullscreen', label: 'Toggle fullscreen', section: 'View', icon: Maximize,
    enabled: () => document.fullscreenEnabled,
    run: () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => toast('Fullscreen is not available here.', { tone: 'danger' })),
  },

  {
    id: 'save', label: 'Save now', section: 'Board', icon: Save, keys: ['mod+s'],
    run: (s) => void s.save().then(async () => {
      if (useEditor.getState().saveStatus !== 'saved') return;
      await sync?.run();
      toast(sync?.status.state === 'idle' ? 'Saved to your account.' : 'Saved on this device.');
    }),
  },
  { id: 'share', label: 'Share…', section: 'Board', icon: UserPlus, enabled: () => account !== null && allows(useEditor.getState().role, 'admin'), run: openDialog('share') },
  { id: 'history', label: 'Version history…', section: 'Board', icon: History, enabled: () => account !== null, run: openDialog('history') },
  { id: 'favorite', label: 'Toggle favorite', section: 'Board', icon: Star, run: (s) => void s.toggleFavorite() },
  { id: 'open', label: 'Open file…', section: 'Board', icon: FolderOpen, keys: ['mod+o'], run: openBoardFile },
  { id: 'export', label: 'Export…', section: 'Board', icon: Download, keys: ['mod+shift+e'], enabled: hasContent, run: openDialog('export') },
  { id: 'clear', label: 'Clear board…', section: 'Board', icon: Trash2, enabled: hasContent, run: openDialog('clear') },
  { id: 'help', label: 'Keyboard shortcuts', section: 'Board', icon: Keyboard, keys: ['?', 'shift+?'], run: openDialog('help') },
  { id: 'palette', label: 'Command palette', section: 'Board', icon: Keyboard, keys: ['mod+k'], run: openDialog('palette') },
];

const BY_ID = new Map(ACTIONS.map((a) => [a.id, a]));

export function action(id: string): Action {
  const found = BY_ID.get(id);
  if (!found) throw new Error(`Unknown action: ${id}`);
  return found;
}

const VIEWER = new Set(['tool.hand', 'favorite', 'export', 'help', 'palette']);

export function isEnabled(a: Action, session: EditorSession): boolean {
  if (session.engine.readOnly && a.section !== 'View' && !VIEWER.has(a.id)) return false;
  return a.enabled?.(session) ?? true;
}

export function runAction(id: string, session: EditorSession): void {
  const a = action(id);
  if (isEnabled(a, session)) a.run(session);
}
