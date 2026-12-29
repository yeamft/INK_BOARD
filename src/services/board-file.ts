import { parseBoard, serializeBoard, type BoardFile } from '@/engine/serialization/schema';
import type { InkElement } from '@/types/document';
import { blobToDataUrl, dataUrlToBlob } from '@/utils/data-url';
import type { AssetRepository } from './board-repository';

/** Data URLs for every picture the elements use, so files are self-contained. */
export async function collectAssets(assets: AssetRepository, elements: readonly InkElement[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const el of elements) {
    if (el.type !== 'image' || out.has(el.assetId)) continue;
    const blob = await assets.getAsset(el.assetId);
    if (blob) out.set(el.assetId, await blobToDataUrl(blob));
  }
  return out;
}

export async function writeBoardJson(assets: AssetRepository, board: Omit<BoardFile, 'assets'>): Promise<Blob> {
  const json = serializeBoard({ ...board, assets: Object.fromEntries(await collectAssets(assets, board.elements)) });
  return new Blob([json], { type: 'application/json' });
}

/** The native format is the same document, gzipped. */
export async function writeInkflow(assets: AssetRepository, board: Omit<BoardFile, 'assets'>): Promise<Blob> {
  const stream = (await writeBoardJson(assets, board)).stream().pipeThrough(new CompressionStream('gzip'));
  return new Blob([await new Response(stream).arrayBuffer()], { type: 'application/x-inkflow' });
}

/** Reads either format, stores its pictures and points the elements at them. */
export async function readBoardFile(assets: AssetRepository, file: Blob): Promise<BoardFile> {
  const magic = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  const zipped = magic[0] === 0x1f && magic[1] === 0x8b;
  const text = zipped ? await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).text() : await file.text();
  const board = parseBoard(text);
  // Ids are recomputed from content: a file must never replace an existing picture.
  const ids = new Map<string, string>();
  for (const [id, url] of Object.entries(board.assets ?? {})) ids.set(id, await assets.putAsset(dataUrlToBlob(url)));
  return { ...board, assets: undefined, elements: board.elements.map((el) => (el.type === 'image' ? { ...el, assetId: ids.get(el.assetId) ?? el.assetId } : el)) };
}
