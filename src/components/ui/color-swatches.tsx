import { Pipette } from 'lucide-react';
import type { Color } from '@/types/document';
import { cn } from '@/utils/cn';

export interface Swatch { readonly value: Color; readonly name: string }

export const INK_COLORS: readonly Swatch[] = [
  { value: 'auto', name: 'Ink' }, { value: '#6366F1', name: 'Indigo' }, { value: '#0EA5E9', name: 'Sky' }, { value: '#10B981', name: 'Green' },
  { value: '#F59E0B', name: 'Amber' }, { value: '#EF4444', name: 'Red' }, { value: '#EC4899', name: 'Pink' }, { value: '#71717A', name: 'Gray' },
];
export const HIGHLIGHT_COLORS: readonly Swatch[] = [
  { value: '#FDE047', name: 'Yellow' }, { value: '#86EFAC', name: 'Green' }, { value: '#7DD3FC', name: 'Blue' },
  { value: '#F9A8D4', name: 'Pink' }, { value: '#FDBA74', name: 'Orange' }, { value: '#C4B5FD', name: 'Violet' },
];
export const STICKY_COLORS: readonly Swatch[] = [
  { value: '#FDE68A', name: 'Yellow' }, { value: '#FED7AA', name: 'Orange' }, { value: '#FBCFE8', name: 'Pink' },
  { value: '#DDD6FE', name: 'Violet' }, { value: '#BFDBFE', name: 'Blue' }, { value: '#BBF7D0', name: 'Green' }, { value: '#E4E4E7', name: 'Gray' },
];
export const FILL_COLORS: readonly Swatch[] = [
  { value: 'none', name: 'No fill' }, { value: '#E0E7FF', name: 'Pale indigo' }, { value: '#E0F2FE', name: 'Pale sky' }, { value: '#D1FAE5', name: 'Pale green' },
  { value: '#FEF3C7', name: 'Pale amber' }, { value: '#FEE2E2', name: 'Pale red' }, { value: '#FCE7F3', name: 'Pale pink' }, { value: '#F4F4F5', name: 'Pale gray' },
  { value: '#6366F1', name: 'Indigo' }, { value: '#0EA5E9', name: 'Sky' }, { value: '#10B981', name: 'Green' },
  { value: '#F59E0B', name: 'Amber' }, { value: '#EF4444', name: 'Red' }, { value: '#EC4899', name: 'Pink' }, { value: '#18181B', name: 'Black' }, { value: '#FFFFFF', name: 'White' },
];

export const swatchStyle = (color: Color): React.CSSProperties =>
  color === 'none'
    ? { background: 'linear-gradient(to top right, transparent 46%, #EF4444 46% 54%, transparent 54%)' }
    : { background: color === 'auto' ? 'var(--fg)' : color };

interface ColorSwatchesProps {
  label: string;
  colors: readonly Swatch[];
  /** null when a selection has mixed colors. */
  value: Color | null;
  onChange(color: Color): void;
  className?: string;
}

export function ColorSwatches({ label, colors, value, onChange, className }: ColorSwatchesProps) {
  const custom = value !== null && !colors.some((c) => c.value === value);
  const ring = 'ring-2 ring-primary ring-offset-2 ring-offset-surface';
  return (
    <div role="group" aria-label={label} className={cn('grid grid-cols-9 place-items-center gap-1', className)}>
      {colors.map((c) => (
        <button key={c.value} type="button" aria-label={c.name} aria-pressed={value === c.value} title={c.name} onClick={() => onChange(c.value)}
          className="group grid size-7 shrink-0 place-items-center rounded-full">
          <span style={swatchStyle(c.value)} className={cn('size-[18px] rounded-full border border-black/10 transition-transform group-hover:scale-110 dark:border-white/15', value === c.value && ring)} />
        </button>
      ))}
      <label title="Custom color" className="relative grid size-7 shrink-0 cursor-pointer place-items-center rounded-full focus-within:outline-2 focus-within:outline-primary">
        <span style={custom ? swatchStyle(value) : undefined} className={cn('grid size-[18px] place-items-center rounded-full text-muted', custom && `border border-black/10 ${ring}`)}>
          {!custom && <Pipette size={14} />}
        </span>
        <input type="color" aria-label="Custom color" value={value?.startsWith('#') ? value : '#6366f1'} onChange={(e) => onChange(e.target.value.toUpperCase())} className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
    </div>
  );
}
