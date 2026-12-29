import type { BaseElement, InkElement } from '@/types/document';
import { createId } from '@/utils/id';

type Common = Pick<BaseElement, 'id' | 'rotation' | 'opacity' | 'z' | 'groups' | 'locked' | 'hidden'>;

/** Defaults shared by every newly created element. */
export const newElement = (z: number): Common => ({ id: createId(), rotation: 0, opacity: 1, z, groups: [], locked: false, hidden: false });

/** Fills in fields added since schema version 1. Safe to run on current elements. */
export function upgradeElement(el: InkElement): InkElement {
  if (el.locked !== undefined && el.hidden !== undefined && (el.type !== 'shape' || el.flipY !== undefined)) return el;
  const base = { ...el, locked: el.locked ?? false, hidden: el.hidden ?? false };
  return base.type === 'shape' ? { ...base, flipY: base.flipY ?? false } : base;
}
