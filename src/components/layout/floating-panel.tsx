import { cn } from '@/utils/cn';
import type { ComponentProps } from 'react';

/**
 * Surface shared by all floating toolbars. Mouse presses keep keyboard focus on
 * the canvas so shortcuts and Space-to-pan continue to work after a click.
 */
export function FloatingPanel({ className, onMouseDown, ...props }: ComponentProps<'div'>) {
  return (
    <div
      role="toolbar"
      onMouseDown={(e) => {
        if (!(e.target as HTMLElement).closest('input')) e.preventDefault();
        onMouseDown?.(e);
      }}
      className={cn('pointer-events-auto flex items-center gap-0.5 rounded-xl border border-line bg-surface p-1 shadow-float', className)}
      {...props}
    />
  );
}

export const PanelDivider = ({ className }: { className?: string }) => <span aria-hidden className={cn('mx-1 h-5 w-px shrink-0 bg-line', className)} />;
