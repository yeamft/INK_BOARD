import { buildPdf, type PdfPage } from '@/engine/serialization/export-pdf';
import { canvasToBlob, exportArea, renderToCanvas, type ExportContent, type ExportLook } from '@/engine/serialization/export-raster';
import { exportSvg } from '@/engine/serialization/export-svg';
import type { EditorSession } from '@/features/editor/session';
import { collectAssets, writeBoardJson, writeInkflow } from '@/services/board-file';
import { useEditor } from '@/stores/editor-store';
import { safeFilename } from '@/utils/download';

export const FORMATS = ['png', 'jpeg', 'svg', 'pdf', 'inkflow', 'json'] as const;
export type ExportFormat = (typeof FORMATS)[number];
export const isDocument = (f: ExportFormat): boolean => f === 'inkflow' || f === 'json';

export interface ExportItem { readonly name: string; readonly content: ExportContent }
export interface ExportRequest {
  readonly format: ExportFormat;
  readonly items: readonly ExportItem[];
  readonly look: ExportLook;
  readonly scale: number;
}
export interface ExportFile { readonly blob: Blob; readonly filename: string }

/** One board unit is a CSS pixel: 1/96 inch, or 0.75 points. */
const POINTS = 0.75;

export async function exportBoard(session: EditorSession, { format, items, look, scale }: ExportRequest): Promise<ExportFile[]> {
  const { engine, assets } = session;
  const { boardName, background } = useEditor.getState();
  const title = safeFilename(boardName);

  if (format === 'json' || format === 'inkflow') {
    // Documents always hold the whole board, including hidden layers.
    const board = { name: boardName, background, elements: engine.scene.all() };
    return [{ blob: await (format === 'json' ? writeBoardJson : writeInkflow)(assets, board), filename: `${title}.${format}` }];
  }

  const image = (id: string) => engine.assets.get(id);
  await engine.assets.ensure(items.flatMap((i) => i.content.elements).flatMap((el) => (el.type === 'image' ? [el.assetId] : [])));
  const opaque = { ...look, transparent: false };

  if (format === 'pdf') {
    const pages: PdfPage[] = [];
    for (const { content } of items) {
      const area = exportArea(content)!;
      const canvas = renderToCanvas(content, { ...opaque, scale, image });
      const jpeg = new Uint8Array(await (await canvasToBlob(canvas, 'image/jpeg', 0.92)).arrayBuffer());
      pages.push({ jpeg, pixelWidth: canvas.width, pixelHeight: canvas.height, width: (area.maxX - area.minX) * POINTS, height: (area.maxY - area.minY) * POINTS });
    }
    return [{ blob: buildPdf(pages, boardName), filename: `${title}.pdf` }];
  }

  const files: ExportFile[] = [];
  for (const { name, content } of items) {
    const blob = format === 'svg'
      ? new Blob([exportSvg(content, look, await collectAssets(assets, content.elements))], { type: 'image/svg+xml' })
      : await canvasToBlob(renderToCanvas(content, { ...(format === 'jpeg' ? opaque : look), scale, image }), `image/${format}`, 0.92);
    files.push({ blob, filename: `${name ? `${title} - ${safeFilename(name)}` : title}.${format === 'jpeg' ? 'jpg' : format}` });
  }
  return files;
}
