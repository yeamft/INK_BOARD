/** Native image cursors track the pointer with no added latency. */
function image(size: number, body: string, fallback: string): string {
  const s = Math.ceil(size);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}">${body}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${s >> 1} ${s >> 1}, ${fallback}`;
}

export function dotCursor(diameter: number, color: string, halo: string): string {
  const d = Math.min(96, Math.max(4, diameter));
  const size = d + 4;
  const c = Math.ceil(size) / 2;
  return image(size, `<circle cx="${c}" cy="${c}" r="${d / 2}" fill="${color}" stroke="${halo}" stroke-width="1.5"/>`, 'crosshair');
}

export function ringCursor(diameter: number, dark: boolean): string {
  const d = Math.min(96, Math.max(8, diameter));
  const size = d + 4;
  const c = Math.ceil(size) / 2;
  const [line, fill] = dark ? ['#E4E4E7', 'rgba(255,255,255,.12)'] : ['#52525B', 'rgba(255,255,255,.6)'];
  return image(size, `<circle cx="${c}" cy="${c}" r="${d / 2}" fill="${fill}" stroke="${line}" stroke-width="1.5"/>`, 'crosshair');
}
