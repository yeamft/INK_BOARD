import { useMemo } from 'react';
import { strokePathData } from '@/engine/ink/stroke-path';
import type { InkStyle } from '@/types/tools';

/** A wave with a natural pressure swell, drawn by the real ink engine. */
function samplePoints(width: number, height: number): number[] {
  const points: number[] = [];
  const n = 48;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    points.push(8 + t * (width - 16), height / 2 - Math.sin(t * Math.PI * 2) * height * 0.24, 0.25 + 0.6 * Math.sin(t * Math.PI) ** 2);
  }
  return points;
}

export function StrokeSample({ style, width, height }: { style: InkStyle; width: number; height: number }) {
  const { brush, size, smoothing, sensitivity } = style;
  const d = useMemo(
    () => strokePathData({ brush, size: Math.min(size, height * 0.45), smoothing, sensitivity, taperStart: true, taperEnd: true, points: samplePoints(width, height) }),
    [brush, size, smoothing, sensitivity, width, height],
  );
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden>
      <path d={d} fill={style.color === 'auto' ? 'var(--fg)' : style.color} opacity={style.opacity} />
    </svg>
  );
}
