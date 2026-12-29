import { lazy, Suspense } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useEditor } from '@/stores/editor-store';
import { formatShortcut } from '@/utils/platform';
import { ACTIONS } from './actions';
import { useEngine, useSession } from './session-context';

const ExportDialog = lazy(() => import('@/features/export/export-dialog').then((m) => ({ default: m.ExportDialog })));
const CommandPalette = lazy(() => import('./command-palette').then((m) => ({ default: m.CommandPalette })));

const ShareDialog = lazy(() => import('@/features/sharing/share-dialog').then((m) => ({ default: m.ShareDialog })));
const HistoryDialog = lazy(() => import('@/features/history/history-dialog').then((m) => ({ default: m.HistoryDialog })));

export function EditorDialogs() {
  const dialog = useEditor((s) => s.dialog);
  const { engine, boardId } = useSession();
  const name = useEditor((s) => s.boardName);
  const close = (): void => {
    useEditor.setState({ dialog: null });
    requestAnimationFrame(() => engine.focus());
  };
  switch (dialog) {
    case 'export': return <Suspense><ExportDialog onClose={close} /></Suspense>;
    case 'share': return <Suspense><ShareDialog boardId={boardId} name={name} onClose={close} /></Suspense>;
    case 'history': return <Suspense><HistoryDialog onClose={close} /></Suspense>;
    case 'palette': return <Suspense><CommandPalette onClose={close} /></Suspense>;
    case 'help': return <HelpDialog onClose={close} />;
    case 'clear': return <ClearDialog onClose={close} />;
    default: return null;
  }
}

const GESTURES: readonly (readonly [string, string])[] = [
  ['Pan', 'Space + drag, middle mouse, scroll'],
  ['Zoom', `${formatShortcut('mod')} + scroll, or pinch`],
  ['Constrain while drawing or moving', 'Hold Shift'],
  ['Resize from center, drag a copy', 'Hold Alt'],
  ['Nudge selection', 'Arrow keys, Shift for 10×'],
  ['Edit text', 'Double-click'],
];

function HelpDialog({ onClose }: { onClose(): void }) {
  const sections = [...new Set(ACTIONS.map((a) => a.section))];
  const Line = ({ label, value }: { label: string; value: string }) => (
    <div className="flex items-baseline justify-between gap-3 py-1"><dt>{label}</dt><dd className="text-right text-xs text-muted">{value}</dd></div>
  );
  return (
    <Dialog open onClose={onClose} title="Keyboard shortcuts" description="Shortcuts pause while you type." className="max-w-2xl">
      <div className="gap-x-8 px-5 pb-5 sm:columns-2">
        {sections.map((section) => (
          <dl key={section} className="mb-4 break-inside-avoid">
            <h3 className="mb-1 text-xs font-semibold text-primary-fg">{section}</h3>
            {ACTIONS.filter((a) => a.section === section && a.keys).map((a) => <Line key={a.id} label={a.label} value={formatShortcut(a.keys![0])} />)}
          </dl>
        ))}
        <dl className="break-inside-avoid">
          <h3 className="mb-1 text-xs font-semibold text-primary-fg">Gestures</h3>
          {GESTURES.map(([label, value]) => <Line key={label} label={label} value={value} />)}
        </dl>
      </div>
    </Dialog>
  );
}

function ClearDialog({ onClose }: { onClose(): void }) {
  const engine = useEngine();
  return (
    <Dialog open onClose={onClose} title="Clear this board?" description="Everything on the board is removed. You can undo this until you close the page." className="max-w-sm">
      <div className="flex justify-end gap-2 px-5 pb-5">
        <Button variant="outline" size="md" onClick={onClose}>Keep content</Button>
        <Button variant="danger" size="md" onClick={() => {
          engine.replaceAll([], 'Clear board');
          onClose();
        }}>Clear board</Button>
      </div>
    </Dialog>
  );
}
