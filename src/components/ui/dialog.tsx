import { X } from 'lucide-react';
import { Dialog as D } from 'radix-ui';
import type { ReactNode } from 'react';
import { cn } from '@/utils/cn';
import { Button } from './button';

interface DialogProps {
  open: boolean;
  onClose(): void;
  title: string;
  description: string;
  children: ReactNode;
  className?: string;
  /** Keeps the title for assistive technology only. */
  bare?: boolean;
}

export function Dialog({ open, onClose, title, description, children, className, bare }: DialogProps) {
  return (
    <D.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-black/25 dark:bg-black/50" />
        <D.Content
          className={cn(
            'fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-32px)] w-[calc(100vw-24px)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-[14px] border border-line bg-surface shadow-float outline-none',
            className,
          )}
        >
          <div className={bare ? 'sr-only' : 'flex items-start justify-between gap-4 px-5 pt-4 pb-3'}>
            <div>
              <D.Title className="text-[15px] font-semibold">{title}</D.Title>
              <D.Description className="mt-0.5 text-muted">{description}</D.Description>
            </div>
            {!bare && <D.Close asChild><Button size="sm" aria-label="Close" className="-mr-2"><X size={16} /></Button></D.Close>}
          </div>
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
