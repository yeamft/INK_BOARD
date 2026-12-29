import { AnimatePresence, m } from 'framer-motion';
import { PanelsTopLeft } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { SelectionToolbar } from '@/features/selection/selection-toolbar';
import { TextEditor } from '@/features/text/text-editor';
import { SidePanel } from '@/features/layers/side-panel';
import { useEditor } from '@/stores/editor-store';
import { account } from '@/services/repository';
import { allows } from '@/types/document';
import { usePreferences } from '@/stores/preferences-store';
import { useClipboard } from './clipboard';
import { EditorDialogs } from './dialogs';
import { EditorContextMenu } from './editor-context-menu';
import { useSession } from './session-context';
import { ToolRail } from './tool-rail';
import { TopBar } from './top-bar';
import { useFileDrop } from './use-file-drop';
import { useShortcuts } from './use-shortcuts';
import { ZoomBar } from './zoom-bar';

export function Editor() {
  const session = useSession();
  const host = useRef<HTMLDivElement>(null);
  const focusMode = useEditor((s) => s.focusMode);
  useShortcuts(session);
  useClipboard(session);
  const dropping = useFileDrop(session);
  const panel = usePreferences((s) => s.panel);
  const canEdit = useEditor((s) => allows(s.role, 'editor'));

  useLayoutEffect(() => {
    const { engine } = session;
    const detach = engine.attach(host.current!);
    engine.setTheme(engine.themeName);
    engine.setBackground(useEditor.getState().background);
    engine.focus();
    return detach;
  }, [session]);

  return (
    <main className="fixed inset-0 overflow-hidden">
      <div ref={host} tabIndex={0} role="application" aria-label="Whiteboard canvas" className="canvas-host absolute inset-0" />
      <EmptyHint />
      <TextEditor />
      <AnimatePresence initial={false}>
        {!focusMode && (
          <m.div key="chrome" className="pointer-events-none absolute inset-0 [&>*]:pointer-events-auto" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
            <TopBar />
            {canEdit && <div className="!pointer-events-none"><ToolRail /></div>}
            <ZoomBar />
            {canEdit && panel && <SidePanel panel={panel} />}
            {canEdit && <SelectionToolbar />}
          </m.div>
        )}
      </AnimatePresence>
      {focusMode && (
        <Button variant="outline" aria-label="Leave focus mode" title="Leave focus mode (Tab)" onClick={() => useEditor.setState({ focusMode: false })}
          className="absolute right-3 bottom-3 border-transparent text-muted opacity-60 hover:opacity-100">
          <PanelsTopLeft size={18} />
        </Button>
      )}
      {dropping && <div className="pointer-events-none absolute inset-2 z-30 grid place-items-center rounded-[14px] border-2 border-dashed border-primary bg-primary/5 text-base font-medium text-primary-fg">Drop images, PDFs or boards</div>}
      <EditorContextMenu />
      <EditorDialogs />
    </main>
  );
}

function EmptyHint() {
  const show = useEditor((s) => s.isEmpty && !s.busy && allows(s.role, 'editor') && s.editingId === null);
  return (
    <AnimatePresence>
      {show && (
        <m.div exit={{ opacity: 0 }} className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="text-center select-none">
            <p style={{ fontFamily: "'Caveat Variable'" }} className="text-4xl text-fg/70">Start writing anywhere</p>
            <p className="mt-2 text-muted">{account ? 'Your ink is saved as you go.' : 'Your ink is saved on this device as you go.'}</p>
          </div>
        </m.div>
      )}
    </AnimatePresence>
  );
}
