import { useEffect } from 'react';
import { isTextTarget } from '@/engine/input/input-controller';
import { useEditor } from '@/stores/editor-store';
import { ACTIONS, isEnabled, type Action } from './actions';
import type { EditorSession } from './session';

const BY_COMBO = new Map<string, Action>(ACTIONS.filter((a) => !a.native).flatMap((a) => (a.keys ?? []).map((k) => [k, a] as const)));
const NUDGE: Record<string, readonly [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
/** Work even while typing or with a dialog open, because the browser default would be harmful. */
const GLOBAL = new Set(['save', 'palette']);

/** Normalises an event to a combo such as `mod+shift+z`. */
export function comboOf(e: KeyboardEvent): string {
  let key = e.key.toLowerCase();
  // Non-Latin layouts (Amharic, Cyrillic, …) still press the same physical letter.
  if (/^Key[A-Z]$/.test(e.code) && !/^[a-z]$/.test(key)) key = e.code.slice(3).toLowerCase();
  else if (/^Digit\d$/.test(e.code)) key = e.code.slice(5);
  else if (e.code === 'Backslash') key = '\\';
  else if (e.code === 'BracketLeft') key = '[';
  else if (e.code === 'BracketRight') key = ']';
  return `${e.ctrlKey || e.metaKey ? 'mod+' : ''}${e.shiftKey ? 'shift+' : ''}${key}`;
}

export function useShortcuts(session: EditorSession): void {
  useEffect(() => {
    const { engine } = session;
    const onKey = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.isComposing) return;
      const matched = BY_COMBO.get(comboOf(e));
      const typing = isTextTarget(e.target);
      const overlay = document.querySelector('[role="dialog"], [role="menu"]') !== null;
      if ((typing || overlay) && !(matched && GLOBAL.has(matched.id))) return;
      if (e.altKey && !NUDGE[e.key]) return;

      if (e.key === 'Escape') {
        if (useEditor.getState().focusMode && !engine.interacting && engine.selection.size === 0) useEditor.setState({ focusMode: false });
        else engine.cancel();
        return;
      }
      const nudge = NUDGE[e.key];
      if (nudge && engine.selection.size > 0) {
        if ((e.target as Element | null)?.closest?.('[role="toolbar"], [role="slider"]')) return;
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        return engine.nudge(nudge[0] * step, nudge[1] * step);
      }
      if (!matched) return;
      // Tab only toggles focus mode from the canvas; inside toolbars it keeps moving focus.
      if (matched.id === 'focusMode' && document.activeElement !== document.body && !document.activeElement?.closest('.canvas-host')) return;
      e.preventDefault();
      if (e.repeat && !['undo', 'redo', 'zoomIn', 'zoomOut'].includes(matched.id)) return;
      if (isEnabled(matched, session)) matched.run(session);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [session]);
}
