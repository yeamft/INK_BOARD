import { Eye, EyeOff, LockKeyhole, LockKeyholeOpen } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { useEngine } from '@/features/editor/session-context';
import { useEditor } from '@/stores/editor-store';
import type { InkElement } from '@/types/document';
import { cn } from '@/utils/cn';
import { ELEMENT_ICONS, elementLabel } from './element-label';

const ROW = 32;
const OVERSCAN = 6;

/** Front-to-back list. Only visible rows are mounted, so 10,000 layers stay fast. */
export function LayersPanel() {
  const engine = useEngine();
  const version = useEditor((s) => s.version);
  const selected = useEditor((s) => s.selected);
  const selectedIds = useMemo(() => new Set(selected.map((el) => el.id)), [selected]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` stands for the scene's content
  const layers = useMemo(() => engine.scene.all().toReversed(), [engine, version]);
  const list = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState(0);
  const [height, setHeight] = useState(400);
  const [renaming, setRenaming] = useState<string | null>(null);
  /** Row boundary the dragged layers would drop at. */
  const [drop, setDrop] = useState<number | null>(null);
  const drag = useRef<{ id: string; y: number; active: boolean } | null>(null);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setHeight(entry.contentRect.height));
    observer.observe(list.current!);
    return () => observer.disconnect();
  }, []);

  // Reveal what was selected on the canvas.
  const lastSelected = selected.at(-1)?.id;
  useEffect(() => {
    const node = list.current;
    const index = layers.findIndex((el) => el.id === lastSelected);
    if (!node || index < 0) return;
    if (index * ROW < node.scrollTop) node.scrollTop = index * ROW;
    else if ((index + 1) * ROW > node.scrollTop + node.clientHeight) node.scrollTop = (index + 1) * ROW - node.clientHeight;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only follow selection changes, not edits
  }, [lastSelected]);

  const select = (el: InkElement, e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }): void => {
    if (engine.tool !== 'select') engine.setTool('select');
    if (e.shiftKey && lastSelected) {
      const [a, b] = [layers.findIndex((l) => l.id === lastSelected), layers.indexOf(el)].sort((x, y) => x - y);
      engine.setSelection(layers.slice(a, b + 1).map((l) => l.id));
    } else if (e.ctrlKey || e.metaKey) {
      engine.setSelection(selectedIds.has(el.id) ? [...selectedIds].filter((id) => id !== el.id) : [...selectedIds, el.id]);
    } else {
      engine.setSelection([el.id]);
    }
  };

  const onMove = (e: PointerEvent): void => {
    const d = drag.current;
    if (!d) return;
    if (!d.active && Math.abs(e.clientY - d.y) < 5) return;
    d.active = true;
    const node = list.current!;
    const y = e.clientY - node.getBoundingClientRect().top + node.scrollTop;
    setDrop(Math.max(0, Math.min(layers.length, Math.round(y / ROW))));
  };
  const onUp = (): void => {
    const d = drag.current;
    drag.current = null;
    setDrop(null);
    if (!d?.active || drop === null) return;
    const ids = selectedIds.has(d.id) ? selectedIds : new Set([d.id]);
    // The list runs front to back, so dropping at a boundary means "above the next layer".
    engine.moveLayers(ids, layers.slice(drop).find((el) => !ids.has(el.id))?.id ?? null);
  };

  const start = Math.max(0, Math.floor(scroll / ROW) - OVERSCAN);
  const rows = layers.slice(start, Math.ceil((scroll + height) / ROW) + OVERSCAN);
  return (
    <div ref={list} role="listbox" aria-label="Layers" aria-multiselectable onScroll={(e) => setScroll(e.currentTarget.scrollTop)} className="min-h-24 flex-1 overflow-y-auto px-1.5 pb-1.5">
      {layers.length === 0 && <p className="px-1.5 pb-3 text-muted">Everything you add to the board is listed here.</p>}
      <div className="relative" style={{ height: layers.length * ROW }} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => {
        drag.current = null;
        setDrop(null);
      }}>
        {rows.map((el, i) => {
          const Icon = ELEMENT_ICONS[el.type];
          const label = elementLabel(el);
          return (
            <div key={el.id} role="option" aria-selected={selectedIds.has(el.id)} aria-label={label} tabIndex={0} style={{ top: (start + i) * ROW, height: ROW }}
              onPointerDown={(e) => {
                if (e.button !== 0 || (e.target as HTMLElement).closest('button, input')) return;
                drag.current = { id: el.id, y: e.clientY, active: false };
                e.currentTarget.parentElement!.setPointerCapture(e.pointerId);
                if (!selectedIds.has(el.id) || e.shiftKey || e.ctrlKey || e.metaKey) select(el, e);
              }}
              onKeyDown={(e) => {
                if (e.target === e.currentTarget && e.key === 'Enter') select(el, e);
              }}
              onDoubleClick={() => 'name' in el && setRenaming(el.id)}
              className={cn('group absolute inset-x-0 flex touch-pan-y items-center gap-2 rounded-lg pr-1 pl-2 select-none hover:bg-hover', selectedIds.has(el.id) && 'bg-primary-soft text-primary-fg hover:bg-primary-soft', el.hidden && 'opacity-50')}>
              <Icon size={14} className="shrink-0 opacity-70" />
              {renaming === el.id
                ? <input autoFocus aria-label="Layer name" defaultValue={label} maxLength={120} className="h-6 min-w-0 flex-1 rounded bg-surface px-1 text-fg outline-primary"
                    onFocus={(e) => e.target.select()}
                    onBlur={(e) => {
                      engine.renameElement(el.id, e.target.value);
                      setRenaming(null);
                    }}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === 'Escape') && e.currentTarget.blur()} />
                : <span className="min-w-0 flex-1 truncate">{label}</span>}
              <Toggle on={el.locked} label={el.locked ? `Unlock ${label}` : `Lock ${label}`} onClick={() => engine.setFlags([el.id], { locked: !el.locked })}>
                {el.locked ? <LockKeyhole size={13} /> : <LockKeyholeOpen size={13} />}
              </Toggle>
              <Toggle on={el.hidden} label={el.hidden ? `Show ${label}` : `Hide ${label}`} onClick={() => engine.setFlags([el.id], { hidden: !el.hidden })}>
                {el.hidden ? <EyeOff size={13} /> : <Eye size={13} />}
              </Toggle>
            </div>
          );
        })}
        {drop !== null && <div className="pointer-events-none absolute inset-x-1 h-0.5 rounded-full bg-primary" style={{ top: drop * ROW - 1 }} />}
      </div>
    </div>
  );
}

function Toggle({ on, label, onClick, children }: { on: boolean; label: string; onClick(): void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} aria-pressed={on} title={label} onClick={onClick}
      className={cn('grid size-6 shrink-0 place-items-center rounded-md text-muted hover:text-fg', !on && 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-60')}>
      {children}
    </button>
  );
}
