import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { canvasToBlob } from '@/engine/serialization/export-raster';

export interface PdfPageImage { readonly blob: Blob; readonly width: number; readonly height: number }

/** Page pixels per point; about 180 dpi, legible up to roughly 250% zoom. */
const RENDER_SCALE = 2.5;
const MAX_SIDE = 4096;
/** PDF points to board units, so a page appears at its CSS size. */
const UNITS = 96 / 72;

/** Renders pages one at a time to keep memory flat. Loaded only when a PDF is added. */
export async function* renderPdf(file: Blob, maxPages: number): AsyncGenerator<PdfPageImage & { page: number; total: number }> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
  try {
    const doc = await task.promise;
    for (let i = 1; i <= Math.min(doc.numPages, maxPages); i++) {
      const page = await doc.getPage(i);
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(RENDER_SCALE, MAX_SIDE / Math.max(size.width, size.height)) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, viewport }).promise;
      const blob = await canvasToBlob(canvas, 'image/webp', 0.92);
      page.cleanup();
      yield { blob, width: size.width * UNITS, height: size.height * UNITS, page: i, total: doc.numPages };
    }
  } finally {
    await task.destroy();
  }
}
