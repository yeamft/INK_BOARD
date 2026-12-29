import { useState } from 'react';
import type { Box } from '@/engine/geometry/bounds';
import { selectionBox } from '@/engine/geometry/element-geometry';
import { useSession } from '@/features/editor/session-context';
import { action, isEnabled } from '@/features/editor/actions';
import { ActionButton } from '@/features/editor/top-bar';
import { useEditor } from '@/stores/editor-store';

const degrees = (radians: number): number => Math.round((radians * 1800) / Math.PI) / 10;
const round = (v: number): number => Math.round(v * 10) / 10;

export function ArrangePanel() {
  const session = useSession();
  const { engine } = session;
  const selected = useEditor((s) => s.selected);
  if (selected.length === 0) return <p className="px-3 pb-4 text-muted">Select something to edit its position, size and alignment.</p>;

  const box = selectionBox(selected)!;
  const only = selected.length === 1 ? selected[0] : null;
  const locked = selected.some((el) => el.locked);
  const set = (patch: Partial<Box>): void => engine.setSelectionBox(patch);
  const sizable = only !== null && !locked;
  return (
    <div className="space-y-3 overflow-y-auto px-3 pb-3">
      <div className="grid grid-cols-2 gap-1.5">
        <NumberField label="X" value={round(box.x)} disabled={locked} onCommit={(x) => set({ x })} />
        <NumberField label="Y" value={round(box.y)} disabled={locked} onCommit={(y) => set({ y })} />
        <NumberField label="W" name="Width" value={round(box.w)} disabled={!sizable} onCommit={(w) => set({ w })} />
        <NumberField label="H" name="Height" value={round(box.h)} disabled={!sizable || only?.type === 'text'} onCommit={(h) => set({ h })} />
        <NumberField label="°" name="Rotation" value={only ? degrees(only.rotation) : 0} disabled={!sizable || only?.type === 'line' || only?.type === 'frame'} onCommit={(d) => set({ rotation: (d * Math.PI) / 180 })} />
      </div>
      <Row label="Align" ids={['align.left', 'align.center', 'align.right', 'align.top', 'align.middle', 'align.bottom']} />
      <Row label="Distribute and flip" ids={['distribute.h', 'distribute.v', 'flip.h', 'flip.v']} />
      <Row label="Order" ids={['back', 'backward', 'forward', 'front']} />
      <Row label="Group and lock" ids={['group', 'ungroup', locked ? 'unlock' : 'lock']} />
    </div>
  );
}

function Row({ label, ids }: { label: string; ids: readonly string[] }) {
  const session = useSession();
  return (
    <div>
      <div className="mb-1 text-xs text-muted">{label}</div>
      <div role="group" aria-label={label} className="flex justify-start gap-0.5">
        {ids.map((id) => <ActionButton key={id} id={id} enabled={isEnabled(action(id), session)} />)}
      </div>
    </div>
  );
}

interface NumberFieldProps { label: string; name?: string; value: number; disabled: boolean; onCommit(value: number): void }

function NumberField({ label, name = label, value, disabled, onCommit }: NumberFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (): void => {
    const next = Number(draft);
    if (draft !== null && draft.trim() !== '' && Number.isFinite(next) && next !== value) onCommit(next);
    setDraft(null);
  };
  return (
    <label className="flex h-8 items-center gap-1.5 rounded-lg border border-line px-2 focus-within:border-primary has-disabled:opacity-45">
      <span aria-hidden className="w-3 text-xs text-muted">{label}</span>
      <input aria-label={name} inputMode="decimal" disabled={disabled} value={draft ?? value} onFocus={(e) => e.target.select()} onChange={(e) => setDraft(e.target.value)} onBlur={commit}
        onKeyDown={(e) => {
          const step = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
          if (step) {
            e.preventDefault();
            setDraft(null);
            onCommit(round((Number(draft ?? value) || 0) + step * (e.shiftKey ? 10 : 1)));
          } else if (e.key === 'Enter') commit();
          else if (e.key === 'Escape') setDraft(null);
        }}
        className="w-full min-w-0 bg-transparent tabular-nums outline-none" />
    </label>
  );
}
