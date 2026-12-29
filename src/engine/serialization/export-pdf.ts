export interface PdfPage {
  /** Baseline JPEG data. */
  readonly jpeg: Uint8Array;
  readonly pixelWidth: number;
  readonly pixelHeight: number;
  /** Page size in points (1/72 inch). */
  readonly width: number;
  readonly height: number;
}

/** PDF readers reject pages longer than this many points. */
const MAX_PAGE = 14_400;

/**
 * Writes a PDF with one full-page JPEG per page. The format needs so little for
 * this that a PDF library would be mostly dead weight.
 */
export function buildPdf(pages: readonly PdfPage[], title: string): Blob {
  const encoder = new TextEncoder();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const offsets: number[] = [];
  let length = 0;
  const write = (data: string | Uint8Array): void => {
    const bytes = typeof data === 'string' ? encoder.encode(data) : new Uint8Array(data);
    chunks.push(bytes);
    length += bytes.length;
  };
  const object = (id: number, content: () => void): void => {
    offsets[id] = length;
    write(`${id} 0 obj\n`);
    content();
    write('\nendobj\n');
  };
  const f = (v: number): string => v.toFixed(2);
  // UTF-16BE hex handles every script in the title.
  const hexTitle = `FEFF${Array.from({ length: title.length }, (_, i) => title.charCodeAt(i).toString(16).padStart(4, '0')).join('')}`;

  write('%PDF-1.4\n');
  write(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  object(1, () => write('<< /Type /Catalog /Pages 2 0 R >>'));
  object(2, () => write(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + i * 3} 0 R`).join(' ')}] >>`));
  object(3, () => write(`<< /Title <${hexTitle}> /Producer (InkFlow) >>`));
  pages.forEach((page, i) => {
    const id = 4 + i * 3;
    const s = Math.min(1, MAX_PAGE / Math.max(page.width, page.height));
    const [w, h] = [f(page.width * s), f(page.height * s)];
    const draw = `q ${w} 0 0 ${h} 0 0 cm /I Do Q`;
    object(id, () => write(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /I ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R >>`));
    object(id + 1, () => {
      write(`<< /Type /XObject /Subtype /Image /Width ${page.pixelWidth} /Height ${page.pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`);
      write(page.jpeg);
      write('\nendstream');
    });
    object(id + 2, () => write(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
  });
  const xref = length;
  const count = 4 + pages.length * 3;
  write(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let id = 1; id < count; id++) write(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  write(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks, { type: 'application/pdf' });
}
