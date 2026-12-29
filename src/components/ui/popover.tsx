import { Popover as P } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '@/utils/cn';

export const Popover = P.Root;
export const PopoverTrigger = P.Trigger;

export function PopoverContent({ className, ...props }: ComponentProps<typeof P.Content>) {
  return (
    <P.Portal>
      <P.Content
        sideOffset={10}
        collisionPadding={12}
        className={cn('z-40 rounded-xl border border-line bg-surface p-3 shadow-float outline-none', className)}
        {...props}
      />
    </P.Portal>
  );
}
