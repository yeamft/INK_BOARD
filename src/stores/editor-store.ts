import { create } from 'zustand';
import type { Bounds } from '@/engine/geometry/bounds';
import type { SaveStatus } from '@/services/autosave';
import type { Background, InkElement, Role } from '@/types/document';
import type { ToolId } from '@/types/tools';

export type DialogId = 'export' | 'help' | 'palette' | 'clear' | 'share' | 'history';

/** UI-facing mirror of engine state plus view-only state. The engine stays authoritative. */
interface EditorState {
  tool: ToolId;
  selected: readonly InkElement[];
  editingId: string | null;
  busy: boolean;
  canUndo: boolean;
  canRedo: boolean;
  isEmpty: boolean;
  zoom: number;
  boardName: string;
  favorite: boolean;
  role: Role;
  /** The board was deleted, or access to it was withdrawn, while it was open. */
  gone: boolean;
  /** Mirrors `Scene.version`, except during gestures. */
  version: number;
  exportRegion: Bounds | null;
  background: Background;
  saveStatus: SaveStatus;
  focusMode: boolean;
  dialog: DialogId | null;
  menuAt: { x: number; y: number } | null;
}

export const INITIAL_EDITOR: EditorState = {
  tool: 'pen', selected: [], editingId: null, busy: false, canUndo: false, canRedo: false, isEmpty: true, zoom: 1,
  boardName: 'Untitled board', favorite: false, role: 'owner', gone: false, version: 0, exportRegion: null, background: 'dots', saveStatus: 'saved', focusMode: false, dialog: null, menuAt: null,
};

/** Belongs to whichever board is open; reset when a session starts. */
export const useEditor = create<EditorState>()(() => INITIAL_EDITOR);
