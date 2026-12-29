import { Frame, Image, PenLine, Slash, Square, StickyNote, Type, type LucideIcon } from 'lucide-react';
import { BRUSH_SPECS } from '@/engine/ink/brushes';
import { SHAPE_LABELS } from '@/features/shapes/shape-icon';
import type { ElementType, InkElement } from '@/types/document';

export const ELEMENT_ICONS: Record<ElementType, LucideIcon> = {
  stroke: PenLine, shape: Square, line: Slash, text: Type, sticky: StickyNote, image: Image, frame: Frame,
};

const firstLine = (text: string): string => text.trim().split('\n')[0].slice(0, 60);

/** A name people can recognise in the layers list. */
export function elementLabel(el: InkElement): string {
  switch (el.type) {
    case 'stroke': return BRUSH_SPECS[el.brush].label;
    case 'shape': return firstLine(el.text) || SHAPE_LABELS[el.shape];
    case 'line': return el.startHead === 'none' && el.endHead === 'none' ? 'Line' : 'Arrow';
    case 'text': return firstLine(el.text) || 'Text';
    case 'sticky': return firstLine(el.text) || 'Sticky note';
    case 'image': case 'frame': return el.name;
  }
}
