import { AssetCache } from '@/engine/assets';
import type { Bounds } from '@/engine/geometry/bounds';
import { visualBounds } from '@/engine/geometry/element-geometry';
import { canvasToBlob, renderToCanvas, type ImageLookup } from '@/engine/serialization/export-raster';
import type { InkElement } from '@/types/document';
import type { BoardAssets, BoardRepository, Thumbnails, WorkspaceRepository } from './board-repository';

export const THUMBNAIL = { width: 480, height: 300 } as const;

/** Frames the content at the thumbnail's aspect ratio without blowing up small boards. */
export function thumbnailArea(elements: readonly InkElement[]): Bounds {
  const b = visualBounds(elements) ?? { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  const margin = 1.12;
  const ratio = THUMBNAIL.width / THUMBNAIL.height;
  const w = Math.max((b.maxX - b.minX) * margin, (b.maxY - b.minY) * margin * ratio, 560);
  const h = w / ratio;
  const [cx, cy] = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2];
  return { minX: cx - w / 2, minY: cy - h / 2, maxX: cx + w / 2, maxY: cy + h / 2 };
}

export function renderThumbnail(elements: readonly InkElement[], theme: 'light' | 'dark', width: number, image?: ImageLookup): HTMLCanvasElement {
  const area = thumbnailArea(elements);
  return renderToCanvas({ elements, area }, { theme, transparent: false, scale: width / (area.maxX - area.minX), image });
}

/** Returns the board's previews, drawing them from its saved content when missing or outdated. */
export async function boardThumbnails(repository: BoardRepository & BoardAssets & WorkspaceRepository, boardId: string): Promise<Thumbnails | null> {
  const [stored, board] = await Promise.all([repository.getThumbnails(boardId), repository.load(boardId)]);
  if (!board || stored?.updatedAt === board.meta.updatedAt) return stored;
  const elements = board.elements.filter((el) => !el.hidden).sort((a, b) => a.z - b.z);
  const assets = new AssetCache({ load: (id) => repository.getAsset(id, boardId) }, () => {});
  try {
    await Promise.all([
      assets.ensure(elements.flatMap((el) => (el.type === 'image' ? [el.assetId] : []))),
      document.fonts.load("400 16px 'Inter Variable'"), document.fonts.load("400 16px 'Caveat Variable'"),
    ]);
    const draw = (theme: 'light' | 'dark') => canvasToBlob(renderThumbnail(elements, theme, THUMBNAIL.width, (id) => assets.get(id)), 'image/webp', 0.85);
    const [light, dark] = await Promise.all([draw('light'), draw('dark')]);
    const thumbnails = { light, dark, updatedAt: board.meta.updatedAt };
    await repository.putThumbnails(boardId, thumbnails);
    return thumbnails;
  } finally {
    assets.dispose();
  }
}
