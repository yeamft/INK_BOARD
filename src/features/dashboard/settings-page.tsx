import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { Switch } from '@/components/ui/switch';
import { usePreferences } from '@/stores/preferences-store';
import { toast } from '@/stores/toast-store';
import { PageHeader } from './page-header';

export function SettingsPage() {
  const { theme, snapToGrid, smartGuides, penOnly, handwritingToText, set } = usePreferences();
  return (
    <div className="max-w-xl">
      <title>Settings · InkFlow</title>
      <PageHeader title="Settings" text="These apply to this browser." />
      <Group title="Appearance">
        <Setting label="Theme">
          <Segmented label="Theme" value={theme} onChange={(v) => set({ theme: v })}
            options={[{ value: 'light', label: 'Light', content: 'Light' }, { value: 'dark', label: 'Dark', content: 'Dark' }, { value: 'system', label: 'System', content: 'System' }]} />
        </Setting>
      </Group>
      <Group title="Canvas">
        <Setting label="Smart guides" hint="Align and space objects evenly while dragging."><Switch label="Smart guides" checked={smartGuides} onChange={(v) => set({ smartGuides: v })} /></Setting>
        <Setting label="Snap to grid" hint="Takes priority over smart guides."><Switch label="Snap to grid" checked={snapToGrid} onChange={(v) => set({ snapToGrid: v })} /></Setting>
        <Setting label="Only draw with stylus" hint="Fingers pan and zoom instead of drawing."><Switch label="Only draw with stylus" checked={penOnly} onChange={(v) => set({ penOnly: v })} /></Setting>
        <Setting label="Handwriting to text" hint="Turns English handwriting into text when the pen rests. It is read on this device. Drawings stay as they are."><Switch label="Handwriting to text" checked={handwritingToText} onChange={(v) => set({ handwritingToText: v })} /></Setting>
      </Group>
      <StorageSettings />
    </div>
  );
}

const megabytes = (bytes: number): string => `${(bytes / 1_048_576).toLocaleString('en', { maximumFractionDigits: bytes < 10_485_760 ? 1 : 0 })} MB`;

function StorageSettings() {
  const { data, refetch } = useQuery({
    queryKey: ['storage'],
    queryFn: async () => ({
      usage: (await navigator.storage?.estimate?.())?.usage ?? null,
      persisted: (await navigator.storage?.persisted?.()) ?? null,
    }),
  });
  const protect = async (): Promise<void> => {
    const granted = await navigator.storage.persist();
    toast(granted ? 'Your boards are protected from automatic cleanup.' : 'The browser declined. Installing or bookmarking InkFlow can help; exporting boards always works.', { tone: granted ? 'info' : 'danger' });
    await refetch();
  };
  if (!data) return null;
  return (
    <Group title="Storage">
      <Setting label="Space used" hint="All boards and images on this device."><span className="tabular-nums">{data.usage === null ? 'Unknown' : megabytes(data.usage)}</span></Setting>
      {data.persisted !== null && (
        <Setting label="Protect from cleanup" hint="Without this, the browser may delete boards when the device runs low on space.">
          {data.persisted ? <span className="text-success">Protected</span> : <Button variant="outline" size="md" onClick={() => void protect()}>Protect</Button>}
        </Setting>
      )}
    </Group>
  );
}

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mb-8"><h2 className="mb-1 text-[15px] font-semibold">{title}</h2><div className="divide-y divide-line">{children}</div></section>
);

const Setting = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <div className="flex min-h-14 items-center justify-between gap-6 py-2.5">
    <div><div className="font-medium">{label}</div>{hint && <div className="text-xs text-muted">{hint}</div>}</div>
    {children}
  </div>
);
