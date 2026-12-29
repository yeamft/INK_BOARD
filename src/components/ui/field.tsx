import { useId, type ComponentProps } from 'react';
import { cn } from '@/utils/cn';

interface FieldProps extends ComponentProps<'input'> { label: string; error?: string; hint?: string }

export function Field({ label, error, hint, className, ...props }: FieldProps) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block font-medium">{label}</label>
      <input id={id} aria-invalid={Boolean(error)} aria-describedby={note ? `${id}-note` : undefined} {...props}
        className={cn('h-10 w-full rounded-lg border border-line bg-transparent px-3 text-sm outline-none focus:border-primary', error && 'border-danger')} />
      {note && <p id={`${id}-note`} role={error ? 'alert' : undefined} className={cn('mt-1 text-xs', error ? 'text-danger' : 'text-muted')}>{note}</p>}
    </div>
  );
}
