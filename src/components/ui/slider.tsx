import { Slider as S } from 'radix-ui';

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format(value: number): string;
  onChange(value: number): void;
}

export function Slider({ label, value, min, max, step, format, onChange }: SliderProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex justify-between text-xs">
        <span className="text-muted">{label}</span>
        <span className="font-medium tabular-nums">{format(value)}</span>
      </div>
      <S.Root value={[value]} min={min} max={max} step={step} onValueChange={([v]) => onChange(v)} className="relative flex h-5 touch-none items-center">
        <S.Track className="relative h-1 grow rounded-full bg-line"><S.Range className="absolute h-full rounded-full bg-primary" /></S.Track>
        <S.Thumb aria-label={label} className="block size-4 rounded-full border-2 border-primary bg-surface" />
      </S.Root>
    </div>
  );
}
