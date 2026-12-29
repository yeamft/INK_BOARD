import { newElement } from '@/engine/commands/new-element';
import { visualBounds } from '@/engine/geometry/element-geometry';
import type { Vec } from '@/engine/geometry/vec';
import { BoardFileError } from '@/engine/serialization/schema';
import type { EditorSession } from '@/features/editor/session';
import { readBoardFile } from '@/services/board-file';
import { toast } from '@/stores/toast-store';
import type { InkElement } from '@/types/document';
import { readImage } from './images';
import { renderPdf } from './pdf';

const GAP = 40;
const MAX_PDF_PAGES = 100;
const isPdf = (f: File): boolean => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
const isBoard = (f: File): boolean => /\.(inkflow|json)$/i.test(f.name);

async function importImages(session: EditorSession, files: readonly File[], at: Vec): Promise<void> {
  const { width, height } = session.engine.camera.viewport;
  const { zoom } = session.engine.camera;
  const elements: InkElement[] = [];
  let x = 0;
  for (const file of files) {
    try {
      const image = await readImage(file);
      const assetId = await session.assets.putAsset(image.blob);
      // Large photos arrive at a size that fits the current view.
      const s = Math.min(1, (width * 0.6) / zoom / image.width, (height * 0.6) / zoom / image.height);
      const [w, h] = [image.width * s, image.height * s];
      elements.push({ ...newElement(elements.length), type: 'image', assetId, name: file.name || 'Pasted image', flipX: false, flipY: false, x, y: -h / 2, w, h });
      x += w + GAP / 2;
    } catch (error) {
      console.error(error);
      toast(`“${file.name || 'The image'}” could not be added. It may be damaged, in an unsupported format, or too large for this browser's storage.`, { tone: 'danger' });
    }
  }
  const b = visualBounds(elements);
  if (b) session.engine.insert(elements, at.x - (b.minX + b.maxX) / 2, at.y - (b.minY + b.maxY) / 2, 'Add image');
}

/**
 * Each page becomes a frame holding a locked picture. Ink drawn on top stays
 * editable, and moves and exports with its page.
 */
async function importPdf(session: EditorSession, file: File, at: Vec): Promise<void> {
  const name = file.name.replace(/\.pdf$/i, '');
  toast(`Adding “${name}”…`);
  const elements: InkElement[] = [];
  let x = 0;
  let total = 0;
  try {
    for await (const page of renderPdf(file, MAX_PDF_PAGES)) {
      const assetId = await session.assets.putAsset(page.blob);
      const box = { x, y: 0, w: page.width, h: page.height };
      const title = page.total > 1 ? `${name}, page ${page.page}` : name;
      elements.push(
        { ...newElement(elements.length), type: 'frame', name: title, fill: '#FFFFFF', ...box },
        { ...newElement(elements.length + 1), type: 'image', assetId, name: title, flipX: false, flipY: false, ...box, locked: true },
      );
      x += page.width + GAP;
      total = page.total;
    }
  } catch (error) {
    console.error(error);
    const locked = (error as Error).name === 'PasswordException';
    toast(locked ? `“${name}” is password protected.` : `“${name}” could not be read as a PDF.`, { tone: 'danger' });
  }
  if (elements.length === 0) return;
  const first = elements[0];
  session.engine.insert(elements, at.x - first.w / 2, at.y - first.h / 2, 'Add PDF');
  session.engine.zoomToFit('selection');
  if (total > MAX_PDF_PAGES) toast(`Only the first ${MAX_PDF_PAGES} of ${total} pages were added.`);
}

async function importBoard(session: EditorSession, file: File, at: Vec): Promise<void> {
  try {
    const { elements } = await readBoardFile(session.assets, file);
    const b = visualBounds(elements);
    if (b) session.engine.insert(elements, at.x - (b.minX + b.maxX) / 2, at.y - (b.minY + b.maxY) / 2, 'Add board');
  } catch (error) {
    toast(error instanceof BoardFileError ? error.message : `“${file.name}” could not be read.`, { tone: 'danger' });
  }
}

/** Adds dropped, pasted or picked files to the board, centred on `at`. */
export async function importFiles(session: EditorSession, files: readonly File[], at: Vec): Promise<void> {
  if (session.engine.readOnly) return toast('You can view this board but not change it.');
  const images = files.filter((f) => f.type.startsWith('image/'));
  const others = files.filter((f) => !images.includes(f));
  if (images.length > 0) await importImages(session, images, at);
  for (const file of others) {
    if (isPdf(file)) await importPdf(session, file, at);
    else if (isBoard(file)) await importBoard(session, file, at);
    else toast(`“${file.name}” is not supported. Add images, PDFs or InkFlow boards.`, { tone: 'danger' });
  }
}

export function pickFiles(accept: string, onPick: (files: File[]) => void, multiple = true): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = accept;
  input.multiple = multiple;
  input.onchange = () => input.files?.length && onPick([...input.files]);
  input.click();
}
