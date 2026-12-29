import { Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { Slider } from '@/components/ui/slider';
import { BRUSH_SPECS } from '@/engine/ink/brushes';
import { MAX_PRESETS, usePreferences } from '@/stores/preferences-store';
import { toast } from '@/stores/toast-store';
import { BRUSHES } from '@/types/document';
import type { InkStyle } from '@/types/tools';
import { cn } from '@/utils/cn';
import { StrokeSample } from './stroke-sample';

const PEN_BRUSHES = BRUSHES.filter((b) => b !== 'highlighter');
const percent = (v: number): string => `${Math.round(v * 100)}%`;

export function InkSettings({ slot }: { slot: 'pen' | 'highlighter' }) {
  const style = usePreferences((s) => s.styles[slot]);
  const setStyle = usePreferences((s) => s.setStyle);
  const set = (patch: Partial<InkStyle>): void => setStyle(slot, patch);
  const maxSize = slot === 'pen' ? 48 : 80;
  return (
    <div className="space-y-3">
      {slot === 'pen' && (
        <div className="grid grid-cols-2 gap-1">
          {PEN_BRUSHES.map((brush) => {
            const spec = BRUSH_SPECS[brush];
            const active = style.brush === brush;
            return (
              <button key={brush} type="button" aria-pressed={active} title={spec.hint}
                onClick={() => set({ brush, size: spec.defaultSize, opacity: spec.defaultOpacity })}
                className={cn('rounded-lg border border-transparent px-1 pt-1 pb-1.5 text-xs font-medium hover:bg-hover', active && 'border-primary/40 bg-primary-soft text-primary-fg hover:bg-primary-soft')}>
                <StrokeSample style={{ ...style, brush, size: spec.defaultSize, opacity: spec.defaultOpacity }} width={112} height={30} />
                {spec.label}
              </button>
            );
          })}
        </div>
      )}
      <Slider label="Thickness" value={style.size} min={1} max={maxSize} step={0.5} format={(v) => `${v}`} onChange={(size) => set({ size })} />
      <Slider label="Opacity" value={style.opacity} min={0.1} max={1} step={0.05} format={percent} onChange={(opacity) => set({ opacity })} />
      <Slider label="Stabilization" value={style.stabilization} min={0} max={1} step={0.05} format={percent} onChange={(stabilization) => set({ stabilization })} />
      {slot === 'pen' && (
        <>
          <Slider label="Edge smoothness" value={style.smoothing} min={0} max={1} step={0.05} format={percent} onChange={(smoothing) => set({ smoothing })} />
          <Slider label="Pressure sensitivity" value={style.sensitivity} min={0} max={1} step={0.05} format={percent} onChange={(sensitivity) => set({ sensitivity })} />
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-muted">Stylus feel</span>
            <Segmented label="Stylus feel" value={style.pressureCurve < 0 ? 'soft' : style.pressureCurve > 0 ? 'firm' : 'even'}
              options={[{ value: 'soft', label: 'Soft', content: 'Soft' }, { value: 'even', label: 'Even', content: 'Even' }, { value: 'firm', label: 'Firm', content: 'Firm' }]}
              onChange={(v) => set({ pressureCurve: v === 'soft' ? -0.8 : v === 'firm' ? 0.8 : 0 })} />
          </div>
          <Presets current={style} onApply={set} />
        </>
      )}
    </div>
  );
}

function Presets({ current, onApply }: { current: InkStyle; onApply(style: InkStyle): void }) {
  const presets = usePreferences((s) => s.presets);
  const setPreferences = usePreferences((s) => s.set);
  const add = (): void => {
    if (presets.length >= MAX_PRESETS) return toast(`You can keep ${MAX_PRESETS} favorite pens. Remove one first.`);
    setPreferences({ presets: [...presets, current] });
  };
  return (
    <div className="border-t border-line pt-3">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-xs text-muted">Favorite pens</span>
        <Button size="sm" className="size-6" aria-label="Save current pen as favorite" title="Save current pen" onClick={add}><Plus size={14} /></Button>
      </div>
      {presets.length === 0 && <p className="text-xs text-muted">Save the current pen to reuse it later.</p>}
      <div className="grid grid-cols-3 gap-1">
        {presets.map((preset, i) => (
          <div key={i} className="group relative">
            <button type="button" aria-label={`Use favorite pen ${i + 1}: ${BRUSH_SPECS[preset.brush].label}`} onClick={() => onApply(preset)} className="rounded-lg border border-line hover:bg-hover">
              <StrokeSample style={preset} width={74} height={30} />
            </button>
            <button type="button" aria-label={`Remove favorite pen ${i + 1}`} onClick={() => setPreferences({ presets: presets.filter((_, j) => j !== i) })}
              className="absolute -top-1 -right-1 grid size-4 place-items-center rounded-full border border-line bg-surface text-muted hover:text-danger">
              <X size={10} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
