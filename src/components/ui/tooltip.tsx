import { Tooltip as T } from 'radix-ui';
import type { ReactNode } from 'react';

export const TooltipProvider = T.Provider;

interface TooltipProps {
  label: string;
  shortcut?: string;
  side?: 'top' | 'right' | 'bottom' | 'left';
  children: ReactNode;
}

export function Tooltip({ label, shortcut, side = 'bottom', children }: TooltipProps) {
  return (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content side={side} sideOffset={8} className="z-50 flex items-center gap-2 rounded-lg bg-[#18181B] px-2.5 py-1.5 text-xs font-medium text-white shadow-float dark:bg-[#F4F4F5] dark:text-[#18181B]">
          {label}
          {shortcut && <kbd className="font-sans opacity-60">{shortcut}</kbd>}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}
