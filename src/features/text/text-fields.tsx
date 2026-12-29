import { AlignCenter, AlignLeft, AlignRight, Bold, Italic, Strikethrough, Underline } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { FONT_STACKS } from '@/engine/text/layout';
import { ALIGNS, FONTS, type Align, type FontId, type TextStyle } from '@/types/document';

const FONT_LABELS: Record<FontId, string> = { sans: 'Sans', serif: 'Serif', mono: 'Mono', hand: 'Hand' };
const ALIGN_ICONS = { left: AlignLeft, center: AlignCenter, right: AlignRight };
const SIZES = [16, 24, 36, 56];

export const FontField = ({ value, onChange }: { value: FontId | null; onChange(font: FontId): void }) => (
  <Segmented label="Font" value={value} onChange={onChange}
    options={FONTS.map((f) => ({ value: f, label: FONT_LABELS[f], content: <span style={{ fontFamily: FONT_STACKS[f] }}>{FONT_LABELS[f]}</span> }))} />
);

export const AlignField = ({ value, onChange }: { value: Align | null; onChange(align: Align): void }) => (
  <Segmented label="Alignment" value={value} onChange={onChange}
    options={ALIGNS.map((a) => {
      const Icon = ALIGN_ICONS[a];
      return { value: a, label: `Align ${a}`, content: <Icon size={15} /> };
    })} />
);

export type TextStylePatch = Partial<Omit<TextStyle, 'textColor'>>;

interface TypographyFieldsProps {
  value: Pick<TextStyle, 'font' | 'fontSize' | 'bold' | 'italic' | 'underline' | 'strike' | 'align'>;
  onChange(patch: TextStylePatch): void;
}

export function TypographyFields({ value, onChange }: TypographyFieldsProps) {
  const toggles = [
    ['bold', 'Bold', Bold], ['italic', 'Italic', Italic], ['underline', 'Underline', Underline], ['strike', 'Strikethrough', Strikethrough],
  ] as const;
  return (
    <div className="w-60 space-y-2.5">
      <FontField value={value.font} onChange={(font) => onChange({ font })} />
      <div className="flex items-center gap-2">
        <Segmented label="Text size" className="flex-1" value={String(value.fontSize)} onChange={(v) => onChange({ fontSize: Number(v) })}
          options={SIZES.map((s, i) => ({ value: String(s), label: `${s} px`, content: ['S', 'M', 'L', 'XL'][i] }))} />
        <input type="number" aria-label="Font size" min={4} max={400} key={value.fontSize} defaultValue={Math.round(value.fontSize)}
          onBlur={(e) => {
            const size = Math.min(400, Math.max(4, e.target.valueAsNumber));
            if (Number.isFinite(size) && size !== Math.round(value.fontSize)) onChange({ fontSize: size });
          }}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className="h-8 w-14 rounded-lg border border-line bg-surface px-2 text-xs tabular-nums" />
      </div>
      <div className="flex items-center justify-between">
        <div className="flex">
          {toggles.map(([key, label, Icon]) => (
            <Button key={key} size="sm" aria-label={label} title={label} aria-pressed={value[key]} active={value[key]} onClick={() => onChange({ [key]: !value[key] })}><Icon size={15} /></Button>
          ))}
        </div>
        <AlignField value={value.align} onChange={(align) => onChange({ align })} />
      </div>
    </div>
  );
}
