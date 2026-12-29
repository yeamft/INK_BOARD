/**
 * Versioned InkFlow document model.
 *
 * Elements are immutable value objects: every edit produces a new object. That
 * makes history entries cheap (they share references) and lets the renderer key
 * its caches on object identity.
 */
export const SCHEMA_VERSION = 2;

/** `#rrggbb`, `auto` (adapts to the canvas theme) or `none`. */
export type Color = string;

export const BRUSHES = ['ballpoint', 'fountain', 'brush', 'marker', 'pencil', 'calligraphy', 'highlighter'] as const;
export type BrushId = (typeof BRUSHES)[number];

export const SHAPES = ['rectangle', 'rounded', 'ellipse', 'triangle', 'diamond', 'hexagon', 'star'] as const;
export type ShapeKind = (typeof SHAPES)[number];

export const DASHES = ['solid', 'dashed', 'dotted'] as const;
export type Dash = (typeof DASHES)[number];

export const HEADS = ['none', 'arrow', 'triangle', 'dot'] as const;
export type Head = (typeof HEADS)[number];

export const FONTS = ['sans', 'serif', 'mono', 'hand'] as const;
export type FontId = (typeof FONTS)[number];

export const ALIGNS = ['left', 'center', 'right'] as const;
export type Align = (typeof ALIGNS)[number];

export interface BaseElement {
  readonly id: string;
  /** Unrotated box, world units. */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** Radians, about the box centre. */
  readonly rotation: number;
  readonly opacity: number;
  /** Paint order; ties are broken by id. */
  readonly z: number;
  /** Innermost group first, outermost last. */
  readonly groups: readonly string[];
  /** Locked elements ignore the pointer and every edit except unlocking. */
  readonly locked: boolean;
  readonly hidden: boolean;
}

export interface TextStyle {
  readonly font: FontId;
  readonly fontSize: number;
  readonly bold: boolean;
  readonly italic: boolean;
  readonly underline: boolean;
  readonly strike: boolean;
  readonly align: Align;
  readonly textColor: Color;
}

export interface StrokeElement extends BaseElement {
  readonly type: 'stroke';
  readonly brush: BrushId;
  readonly color: Color;
  readonly size: number;
  /** Edge softness, 0–1. */
  readonly smoothing: number;
  /** How strongly pressure changes the width, 0–1. */
  readonly sensitivity: number;
  readonly taperStart: boolean;
  readonly taperEnd: boolean;
  /** Flat x, y, pressure triples relative to (x, y). Already stabilised. */
  readonly points: readonly number[];
}

export interface ShapeElement extends BaseElement, TextStyle {
  readonly type: 'shape';
  readonly shape: ShapeKind;
  readonly stroke: Color;
  readonly fill: Color;
  readonly strokeWidth: number;
  readonly dash: Dash;
  readonly text: string;
  /** Every shape is symmetric left to right, so only vertical flips are stored. */
  readonly flipY: boolean;
}

export interface LineElement extends BaseElement {
  readonly type: 'line';
  /** Endpoints relative to (x, y). Lines bake rotation into their endpoints. */
  readonly start: readonly [number, number];
  readonly end: readonly [number, number];
  /** Perpendicular offset of the curve's midpoint from the chord. */
  readonly bend: number;
  readonly color: Color;
  readonly strokeWidth: number;
  readonly dash: Dash;
  readonly startHead: Head;
  readonly endHead: Head;
}

export interface TextElement extends BaseElement, TextStyle {
  readonly type: 'text';
  readonly text: string;
  /** When true the box hugs the text; otherwise the text wraps at `w`. */
  readonly autoWidth: boolean;
}

export interface StickyElement extends BaseElement {
  readonly type: 'sticky';
  readonly color: Color;
  readonly text: string;
  readonly font: FontId;
  readonly align: Align;
}

export interface ImageElement extends BaseElement {
  readonly type: 'image';
  /** Content hash of the picture in the asset store. */
  readonly assetId: string;
  readonly name: string;
  readonly flipX: boolean;
  readonly flipY: boolean;
}

/** A named region. Whatever lies inside it moves, copies and exports with it. */
export interface FrameElement extends BaseElement {
  readonly type: 'frame';
  readonly name: string;
  /** `auto` is paper: white on light canvases, charcoal on dark ones. */
  readonly fill: Color;
}

export type InkElement = StrokeElement | ShapeElement | LineElement | TextElement | StickyElement | ImageElement | FrameElement;
export type ElementType = InkElement['type'];

export const BACKGROUNDS = ['dots', 'grid', 'ruled', 'isometric', 'blank'] as const;
export type Background = (typeof BACKGROUNDS)[number];

export interface CameraState {
  /** World coordinate at the viewport's top-left corner. */
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

/** Most to least powerful. */
export const ROLES = ['owner', 'admin', 'editor', 'commenter', 'viewer'] as const;
export type Role = (typeof ROLES)[number];
/** Whether `role` may do what `needed` may do. */
export const allows = (role: Role, needed: Role): boolean => ROLES.indexOf(role) <= ROLES.indexOf(needed);

export interface BoardMeta {
  readonly id: string;
  readonly name: string;
  readonly schemaVersion: number;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly background: Background;
  readonly camera: CameraState | null;
  readonly lastOpenedAt: number;
  readonly favorite: boolean;
  readonly folderId: string | null;
  /** Set while the board is in the trash. */
  readonly deletedAt: number | null;
  readonly role: Role;
  /** Set on boards that belong to someone else. */
  readonly ownerName: string | null;
}

export interface Folder {
  readonly id: string;
  readonly name: string;
}

export interface BoardSnapshot {
  readonly meta: BoardMeta;
  readonly elements: readonly InkElement[];
}
