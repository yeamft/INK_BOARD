import { ToggleGroup } from 'radix-ui';
import type { ReactNode } from 'react';
import { cn } from '@/utils/cn';

interface SegmentedProps<T extends string> {
  label: string;
  value: T | null;
  options: readonly { value: NoInfer<T>; label: string; content: ReactNode }[];
  onChange(value: NoInfer<T>): void;
  className?: string;
}

/** Single-choice row of compact buttons. */
export function Segmented<T extends string>({ label, value, options, onChange, className }: SegmentedProps<T>) {
  return (
    <ToggleGroup.Root type="single" aria-label={label} value={value ?? ''} onValueChange={(v) => v && onChange(v as T)} className={cn('flex shrink-0 gap-0.5 rounded-lg bg-hover p-0.5', className)}>
      {options.map((o) => (
        <ToggleGroup.Item key={o.value} value={o.value} aria-label={o.label} title={o.label}
          className="flex h-7 min-w-8 flex-auto whitespace-nowrap items-center justify-center rounded-md px-2 text-xs font-medium text-muted transition-colors hover:text-fg data-[state=on]:bg-surface data-[state=on]:text-primary-fg data-[state=on]:shadow-sm">
          {o.content}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}
