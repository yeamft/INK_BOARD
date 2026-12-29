import { useEffect, useState } from 'react';
import { importFiles } from '@/features/import/import-files';
import type { EditorSession } from './session';

/** Accepts files dropped anywhere on the page; returns whether a drag is over it. */
export function useFileDrop(session: EditorSession): boolean {
  const [over, setOver] = useState(false);
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent): boolean => e.dataTransfer?.types.includes('Files') ?? false;
    const abort = new AbortController();
    const on = (type: 'dragenter' | 'dragover' | 'dragleave' | 'drop', run: (e: DragEvent) => void): void =>
      window.addEventListener(type, (e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        run(e);
      }, { signal: abort.signal });
    on('dragenter', () => setOver(++depth > 0));
    on('dragleave', () => setOver(--depth > 0));
    on('dragover', (e) => { e.dataTransfer!.dropEffect = 'copy'; });
    on('drop', (e) => {
      depth = 0;
      setOver(false);
      // The file list is emptied once this handler returns.
      const files = [...(e.dataTransfer?.files ?? [])];
      void importFiles(session, files, session.engine.camera.toWorld({ x: e.clientX, y: e.clientY }));
    });
    return () => abort.abort();
  }, [session]);
  return over;
}
