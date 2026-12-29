import { ChevronDown } from 'lucide-react';
import { cn } from '@/utils/cn';

interface SelectProps<T extends string> {
  label: string;
  value: T;
  options: readonly { value: NoInfer<T>; label: string }[];
  onChange(value: NoInfer<T>): void;
  className?: string;
}

/** Native select: the best picker on touch devices, and accessible for free. */
export function Select<T extends string>({ label, value, options, onChange, className }: SelectProps<T>) {
  return (
    <div className={cn('relative min-w-0', className)}>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)}
        className="h-8 w-full max-w-56 appearance-none truncate rounded-lg border border-line bg-surface pr-7 pl-2.5 text-[13px] hover:bg-hover">
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <ChevronDown size={14} className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-muted" />
    </div>
  );
}
