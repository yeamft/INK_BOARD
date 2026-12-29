import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { AssetCache } from '@/engine/assets';
import type { BoardFile } from '@/engine/serialization/schema';
import { useSession } from '@/features/editor/session-context';
import type { VersionInfo } from '@/services/cloud/contract';
import { api, sync } from '@/services/repository';
import { useTheme } from '@/services/theme';
import { renderThumbnail } from '@/services/thumbnails';
import { toast } from '@/stores/toast-store';
import { cn } from '@/utils/cn';

const date = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' });
const label = (v: VersionInfo): string => v.name ?? date.format(v.editedAt);
const detail = (v: VersionInfo): string => (v.kind === 'named' ? `${date.format(v.editedAt)}, saved by ${v.author ?? 'a former member'}` : v.kind === 'restore' ? 'Before an older version was restored' : 'Saved automatically');

/** Sends this device's work first, so history always includes it. */
async function upToDate(session: ReturnType<typeof useSession>): Promise<void> {
  await session.save();
  await sync?.run();
  if (sync?.status.state !== 'idle') throw new Error('Version history needs a connection to the server. Your work is saved on this device.');
}

export function HistoryDialog({ onClose }: { onClose(): void }) {
  const session = useSession();
  const { boardId } = session;
  const client = useQueryClient();
  const [chosen, setChosen] = useState<string | null>(null);
  const [name, setName] = useState('');
  const queryKey = ['versions', boardId];
  const { data: versions, error } = useQuery({
    queryKey, retry: false, staleTime: 0,
    queryFn: async () => {
      await upToDate(session);
      return api.versions(boardId);
    },
  });
  const selected = versions?.find((v) => v.id === chosen) ?? versions?.[0];
  const content = useQuery({ queryKey: ['version', selected?.id], queryFn: () => api.version(boardId, selected!.id), enabled: selected !== undefined, staleTime: Infinity });

  const save = useMutation({
    mutationFn: async () => {
      await upToDate(session);
      await api.saveVersion(boardId, name);
    },
    onSuccess: () => {
      setName('');
      return client.invalidateQueries({ queryKey });
    },
  });
  const restore = useMutation({
    mutationFn: async (id: string) => {
      await upToDate(session);
      await api.restoreVersion(boardId, id);
      await sync?.run();
    },
    onSuccess: () => {
      onClose();
      toast('Version restored. What you had before is in the version history.');
    },
  });
  const problem = error ?? save.error ?? restore.error ?? content.error;

  return (
    <Dialog open onClose={onClose} title="Version history" description="InkFlow saves a version when you return to a board after a break, and before large deletions." className="max-w-3xl">
      <div className="grid gap-4 px-5 pb-5 sm:grid-cols-[230px_1fr]">
        <div className="flex min-h-0 flex-col">
          <form className="mb-3 flex gap-2" onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}>
            <input aria-label="Version name" placeholder="Name this moment" value={name} maxLength={120} onChange={(e) => setName(e.target.value)}
              className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-transparent px-2.5 outline-none placeholder:text-muted focus:border-primary" />
            <Button type="submit" variant="outline" size="md" disabled={!name.trim() || save.isPending}>Save</Button>
          </form>
          {versions?.length === 0 && <p className="text-muted">No versions yet. Save one now, or keep working and InkFlow will.</p>}
          <ul aria-label="Versions" className="max-h-40 space-y-0.5 overflow-y-auto sm:max-h-80">
            {versions?.map((v) => (
              <li key={v.id}>
                <button type="button" aria-pressed={v === selected} onClick={() => setChosen(v.id)} className={cn('w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-hover', v === selected && 'bg-primary-soft hover:bg-primary-soft')}>
                  <span className="block truncate font-medium">{label(v)}</span>
                  <span className="block text-xs text-muted">{detail(v)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <div className="aspect-[8/5] overflow-hidden rounded-xl border border-line bg-canvas">{content.data && <VersionPreview board={content.data} />}</div>
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-xs text-muted tabular-nums">{selected && `${selected.elementCount.toLocaleString()} ${selected.elementCount === 1 ? 'object' : 'objects'}`}</p>
            <Button variant="primary" size="md" disabled={!content.data || restore.isPending} onClick={() => selected && restore.mutate(selected.id)}>{restore.isPending ? 'Restoring…' : 'Restore this version'}</Button>
          </div>
        </div>
        {problem && <p role="alert" className="text-danger sm:col-span-2">{problem.message}</p>}
      </div>
    </Dialog>
  );
}

function VersionPreview({ board }: { board: BoardFile }) {
  const { assets } = useSession();
  const theme = useTheme();
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true;
    const pictures = new AssetCache({ load: (id) => assets.getAsset(id) }, () => {});
    const visible = board.elements.filter((el) => !el.hidden).sort((a, b) => a.z - b.z);
    void pictures.ensure(visible.flatMap((el) => (el.type === 'image' ? [el.assetId] : []))).then(() => {
      if (!active || !host.current) return;
      const canvas = renderThumbnail(visible, theme, 960, (id) => pictures.get(id));
      canvas.className = 'size-full object-contain';
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', `Preview with ${visible.length} objects`);
      host.current.replaceChildren(canvas);
    });
    return () => {
      active = false;
      pictures.dispose();
    };
  }, [board, theme, assets]);
  return <div ref={host} className="size-full" />;
}
