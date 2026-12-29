import { canvasToBlob } from '@/engine/serialization/export-raster';

const MAX_SIDE = 4096;
const STORABLE = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

export interface ImportedImage { readonly blob: Blob; readonly width: number; readonly height: number }

/** Decodes a picture; converts SVG and exotic formats, and shrinks oversized ones. */
export async function readImage(file: Blob): Promise<ImportedImage> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    // SVGs without a size report 0.
    const [w, h] = [image.naturalWidth || 512, image.naturalHeight || 512];
    const vector = file.type === 'image/svg+xml';
    const scale = Math.min(vector ? 2 : 1, MAX_SIDE / w, MAX_SIDE / h);
    if (STORABLE.has(file.type) && scale === 1) return { blob: file, width: w, height: h };
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await canvasToBlob(canvas, file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.92);
    return { blob, width: w, height: h };
  } finally {
    URL.revokeObjectURL(url);
  }
}
