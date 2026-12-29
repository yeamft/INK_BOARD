import { AnimatePresence, m } from 'framer-motion';
import { dismissToast, useToasts } from '@/stores/toast-store';
import { cn } from '@/utils/cn';

export function Toaster() {
  const toasts = useToasts((s) => s.toasts);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-3 top-16 z-50 flex flex-col items-center gap-2">
      <AnimatePresence>
        {toasts.map(({ id, message, tone, action }) => (
          <m.div key={id} layout initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className={cn('flex max-w-md items-center gap-3 rounded-xl border border-line bg-surface px-3.5 py-2.5 font-medium shadow-float', tone === 'danger' && 'border-danger/40 text-danger')}>
            {message}
            {action && (
              <button type="button" className="pointer-events-auto shrink-0 rounded-md px-1.5 py-0.5 text-primary-fg hover:bg-primary-soft" onClick={() => {
                action.run();
                dismissToast(id);
              }}>{action.label}</button>
            )}
          </m.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
