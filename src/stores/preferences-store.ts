import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_STYLES, type InkStyle, type ToolStyles } from '@/types/tools';

export type ThemePreference = 'light' | 'dark' | 'system';
export type PanelId = 'arrange' | 'layers';
export const MAX_PRESETS = 6;

interface PreferencesState {
  theme: ThemePreference;
  snapToGrid: boolean;
  smartGuides: boolean;
  panel: PanelId | null;
  /** Dashboard layout. */
  boardView: 'grid' | 'list';
  boardSort: 'opened' | 'edited' | 'created' | 'name';
  penOnly: boolean;
  /** Replaces new pen strokes with text when the pen rests. */
  handwritingToText: boolean;
  styles: ToolStyles;
  presets: InkStyle[];
  set(patch: Partial<Pick<PreferencesState, 'theme' | 'snapToGrid' | 'smartGuides' | 'penOnly' | 'handwritingToText' | 'presets' | 'panel' | 'boardView' | 'boardSort'>>): void;
  setStyle<K extends keyof ToolStyles>(tool: K, patch: Partial<ToolStyles[K]>): void;
}

/** Device-level settings. Board content never lives here. */
export const usePreferences = create<PreferencesState>()(
  persist(
    (set) => ({
      theme: 'system',
      snapToGrid: false,
      smartGuides: true,
      panel: null,
      boardView: 'grid',
      boardSort: 'opened',
      penOnly: false,
      handwritingToText: false,
      styles: DEFAULT_STYLES,
      presets: [],
      set: (patch) => set(patch),
      setStyle: (tool, patch) => set((s) => ({ styles: { ...s.styles, [tool]: { ...s.styles[tool], ...patch } } })),
    }),
    {
      name: 'inkflow:preferences',
      version: 1,
      // Fill in options added after the user's settings were stored.
      merge: (stored, current) => {
        const saved = (stored ?? {}) as Partial<PreferencesState>;
        const styles = Object.fromEntries(
          Object.entries(DEFAULT_STYLES).map(([k, v]) => [k, { ...v, ...saved.styles?.[k as keyof ToolStyles] }]),
        ) as unknown as ToolStyles;
        return { ...current, ...saved, styles };
      },
    },
  ),
);
