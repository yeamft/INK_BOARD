import { X } from 'lucide-react';
import { m } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { usePreferences, type PanelId } from '@/stores/preferences-store';
import { ArrangePanel } from './arrange-panel';
import { LayersPanel } from './layers-panel';

export function SidePanel({ panel }: { panel: PanelId }) {
  const set = usePreferences((s) => s.set);
  const title = panel === 'layers' ? 'Layers' : 'Arrange';
  return (
    <m.aside key={panel} aria-label={title} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.12 }}
      className="absolute top-[66px] right-2 z-20 flex max-h-[calc(100dvh-196px)] w-60 flex-col rounded-xl border border-line bg-surface shadow-float md:right-3 md:max-h-[calc(100dvh-136px)]">
      <header className="flex items-center justify-between py-1.5 pr-1.5 pl-3">
        <h2 className="font-semibold">{title}</h2>
        <Button size="sm" aria-label={`Close ${title.toLowerCase()}`} onClick={() => set({ panel: null })}><X size={15} /></Button>
      </header>
      {panel === 'layers' ? <LayersPanel /> : <ArrangePanel />}
    </m.aside>
  );
}
