import { cornerRadius, shapePolygon } from '@/engine/geometry/shapes';
import { SHAPES, type ShapeKind } from '@/types/document';

export const SHAPE_LABELS: Record<ShapeKind, string> = {
  rectangle: 'Rectangle', rounded: 'Rounded rectangle', ellipse: 'Ellipse', triangle: 'Triangle', diamond: 'Diamond', hexagon: 'Hexagon', star: 'Star',
};

/** Icons come from the same geometry the canvas uses. */
export function ShapeIcon({ kind, size = 18 }: { kind: ShapeKind; size?: number }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinejoin: 'round' as const };
  const flat = kind === 'rectangle' || kind === 'rounded';
  const h = flat ? 14 : 18;
  return (
    <svg width={size} height={size} viewBox="-3 -3 24 24" aria-hidden>
      <g transform={`translate(0 ${(18 - h) / 2})`}>
        {flat
          ? <rect width={18} height={h} rx={kind === 'rounded' ? 5 : cornerRadius(kind, 18, h) / 2} {...common} />
          : <polygon points={shapePolygon(kind, 18, h).map((p) => `${p.x},${p.y}`).join(' ')} {...common} />}
      </g>
    </svg>
  );
}

export const SHAPE_OPTIONS = SHAPES.map((value) => ({ value, label: SHAPE_LABELS[value] }));
