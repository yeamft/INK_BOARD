import { Blend, CaseSensitive, Ellipsis, Spline } from 'lucide-react';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { FloatingPanel, PanelDivider } from '@/components/layout/floating-panel';
import { Button } from '@/components/ui/button';
import { ColorSwatches, FILL_COLORS, HIGHLIGHT_COLORS, INK_COLORS, STICKY_COLORS, swatchStyle } from '@/components/ui/color-swatches';
import { Menu, MenuContent, MenuTrigger } from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Slider } from '@/components/ui/slider';
import { shapeHeightForText } from '@/engine/geometry/shapes';
import { fitText, placedText } from '@/engine/text/layout';
import { ActionButton, ActionItem } from '@/features/editor/top-bar';
import { useEngine } from '@/features/editor/session-context';
import { DashField, HeadField, WidthField } from '@/features/shapes/stroke-fields';
import { AlignField, FontField, TypographyFields, type TextStylePatch } from '@/features/text/text-fields';
import { useEditor } from '@/stores/editor-store';
import type { Color, FrameElement, InkElement, LineElement, ShapeElement, StickyElement, StrokeElement, TextElement } from '@/types/document';
import { returnFocus } from '@/features/editor/return-focus';

/** The shared value of a property across the selection, or null when mixed. */
function shared<T, V>(items: readonly T[], read: (item: T) => V): V | null {
  if (items.length === 0) return null;
  const first = read(items[0]);
  return items.every((item) => read(item) === first) ? first : null;
}

const FRAME_COLORS = [{ value: 'auto', name: 'Paper' }, ...FILL_COLORS.filter((c) => c.name !== 'White')];
const MARGIN = 8;
const TOP_CLEARANCE = 64;

export function SelectionToolbar() {
  const engine = useEngine();
  const selected = useEditor((s) => s.selected);
  const visible = useEditor((s) => s.tool === 'select' && !s.busy && s.selected.length > 0);
  const locked = selected.some((el) => el.locked);
  const ref = useRef<HTMLDivElement>(null);

  // Follows the camera by writing styles directly; React only renders content.
  useLayoutEffect(() => {
    if (!visible) return;
    const place = (): void => {
      const node = ref.current;
      const bounds = engine.selectionBounds();
      if (!node || !bounds) return;
      const titled = selected.some((el) => el.type === 'frame') ? 16 : 0;
      const { width, height } = engine.camera.viewport;
      const a = engine.camera.toScreen({ x: bounds.minX, y: bounds.minY });
      const b = engine.camera.toScreen({ x: bounds.maxX, y: bounds.maxY });
      const above = a.y - node.offsetHeight - 18 - titled;
      const below = b.y + 48; // Clear of the rotation handle.
      const y = above >= TOP_CLEARANCE ? above : below + node.offsetHeight < height - 70 ? below : TOP_CLEARANCE;
      const x = Math.max(MARGIN, Math.min(width - node.offsetWidth - MARGIN, (a.x + b.x - node.offsetWidth) / 2));
      node.style.transform = `translate(${Math.round(x)}px, ${Math.round(Math.max(TOP_CLEARANCE, y))}px)`;
    };
    place();
    return engine.events.on('camera', place);
  }, [engine, visible, selected]);

  if (!visible) return null;
  return (
    <div ref={ref} className="absolute top-0 left-0 z-10 max-w-[calc(100%-16px)]">
      <FloatingPanel aria-label="Selection" className="overflow-x-auto">
        {locked ? <ActionButton id="unlock" /> : (
          <>
            <SelectionControls selected={selected} />
            <ActionButton id="duplicate" />
            <ActionButton id="delete" />
          </>
        )}
        <Menu modal={false}>
          <MenuTrigger asChild><Button size="sm" aria-label="More actions"><Ellipsis size={16} /></Button></MenuTrigger>
          <MenuContent align="end" onCloseAutoFocus={returnFocus(engine)}>
            {['group', 'ungroup', 'front', 'forward', 'backward', 'back', 'flip.h', 'flip.v', locked ? 'unlock' : 'lock', 'copy', 'zoomSelection'].map((id) => <ActionItem key={id} id={id} />)}
          </MenuContent>
        </Menu>
      </FloatingPanel>
    </div>
  );
}

function Control({ label, icon, children }: { label: string; icon: ReactNode; children: ReactNode }) {
  const engine = useEngine();
  return (
    <Popover>
      <PopoverTrigger asChild><Button size="sm" aria-label={label} title={label}>{icon}</Button></PopoverTrigger>
      <PopoverContent aria-label={label} onCloseAutoFocus={returnFocus(engine)}>{children}</PopoverContent>
    </Popover>
  );
}

const Dot = ({ color, ring }: { color: Color | null; ring?: boolean }) => (
  <span
    style={color === null ? { background: 'conic-gradient(#6366F1, #EC4899, #F59E0B, #10B981, #6366F1)' }
      : ring && color !== 'none' ? { border: `3.5px solid ${color === 'auto' ? 'var(--fg)' : color}` } : swatchStyle(color)}
    className="size-[18px] rounded-full border border-black/15 dark:border-white/20" />
);

function SelectionControls({ selected }: { selected: readonly InkElement[] }) {
  const engine = useEngine();
  const strokes = selected.filter((el): el is StrokeElement => el.type === 'stroke');
  const shapes = selected.filter((el): el is ShapeElement => el.type === 'shape');
  const lines = selected.filter((el): el is LineElement => el.type === 'line');
  const texts = selected.filter((el): el is TextElement => el.type === 'text');
  const stickies = selected.filter((el): el is StickyElement => el.type === 'sticky');
  const frames = selected.filter((el): el is FrameElement => el.type === 'frame');
  const typographic = [...texts, ...shapes.filter((s) => s.text !== '')];
  const outlined = [...shapes, ...lines];

  const colorOf = (el: InkElement): Color => (el.type === 'shape' ? el.stroke : el.type === 'text' ? el.textColor : 'color' in el && el.type !== 'sticky' ? el.color : 'none');
  const inkable = [...strokes, ...shapes, ...lines, ...texts];
  const onlyHighlights = strokes.length > 0 && inkable.length === strokes.length && strokes.every((s) => s.brush === 'highlighter');

  const setInk = (color: Color): void => engine.updateSelection('Change color', (el) => {
    if (el.type === 'stroke' || el.type === 'line') return { ...el, color };
    if (el.type === 'shape') return { ...el, stroke: color };
    return el.type === 'text' ? { ...el, textColor: color } : el;
  }, 'ink');
  const setOutline = (patch: Partial<Pick<ShapeElement, 'strokeWidth' | 'dash'>>): void =>
    engine.updateSelection('Change outline', (el) => (el.type === 'shape' || el.type === 'line' ? { ...el, ...patch } : el));
  const setLine = (patch: Partial<Pick<LineElement, 'startHead' | 'endHead'>>): void =>
    engine.updateSelection('Change arrowhead', (el) => (el.type === 'line' ? { ...el, ...patch } : el));
  const setSticky = (patch: Partial<Pick<StickyElement, 'color' | 'font' | 'align'>>): void =>
    engine.updateSelection('Change note', (el) => (el.type === 'sticky' ? { ...el, ...patch } : el), 'color' in patch ? 'note' : null);
  const setType = (patch: TextStylePatch): void => engine.updateSelection('Change text style', (el) => {
    if (el.type === 'text') return fitText({ ...el, ...patch });
    if (el.type !== 'shape') return el;
    const next = { ...el, ...patch };
    return { ...next, h: Math.max(next.h, next.text ? shapeHeightForText(next.shape, placedText(next).height) : 0) };
  });

  const ink = shared(inkable, colorOf);
  const fill = shared(shapes, (s) => s.fill);
  return (
    <>
      {frames.length === 1 && selected.length === 1 && (
        <input key={frames[0].id + frames[0].name} aria-label="Frame name" defaultValue={frames[0].name} maxLength={120}
          onBlur={(e) => engine.renameElement(frames[0].id, e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.currentTarget.blur();
            engine.focus();
          }}
          className="field-sizing-content h-8 max-w-44 min-w-16 rounded-lg bg-transparent px-2 font-medium hover:bg-hover focus:bg-hover focus:outline-none" />
      )}
      {frames.length > 0 && (
        <Control label="Frame fill" icon={<Dot color={shared(frames, (f) => (f.fill === 'auto' ? '#FFFFFF' : f.fill))} />}>
          <ColorSwatches label="Frame fill" colors={FRAME_COLORS} value={shared(frames, (f) => f.fill)}
            onChange={(color) => engine.updateSelection('Change fill', (el) => (el.type === 'frame' ? { ...el, fill: color } : el), 'frame-fill')} />
        </Control>
      )}
      {inkable.length > 0 && (
        <Control label="Color" icon={<Dot color={ink} ring={shapes.length === inkable.length} />}>
          <ColorSwatches label="Color" colors={onlyHighlights ? HIGHLIGHT_COLORS : INK_COLORS} value={ink} onChange={setInk} />
        </Control>
      )}
      {shapes.length > 0 && (
        <Control label="Fill" icon={<Dot color={fill} />}>
          <ColorSwatches label="Fill" colors={FILL_COLORS} value={fill}
            onChange={(color) => engine.updateSelection('Change fill', (el) => (el.type === 'shape' ? { ...el, fill: color } : el), 'fill')} />
        </Control>
      )}
      {stickies.length > 0 && (
        <Control label="Note style" icon={<Dot color={shared(stickies, (s) => s.color)} />}>
          <div className="space-y-2.5">
            <ColorSwatches label="Note color" colors={STICKY_COLORS} value={shared(stickies, (s) => s.color)} onChange={(color) => setSticky({ color })} />
            <FontField value={shared(stickies, (s) => s.font)} onChange={(font) => setSticky({ font })} />
            <AlignField value={shared(stickies, (s) => s.align)} onChange={(align) => setSticky({ align })} />
          </div>
        </Control>
      )}
      {outlined.length > 0 && (
        <Control label="Line style" icon={<Spline size={16} />}>
          <div className="space-y-2.5">
            <WidthField value={shared(outlined, (el) => el.strokeWidth)} onChange={(strokeWidth) => setOutline({ strokeWidth })} />
            <DashField value={shared(outlined, (el) => el.dash)} onChange={(dash) => setOutline({ dash })} />
            {lines.length > 0 && (
              <>
                <HeadField label="Start" end="start" value={shared(lines, (l) => l.startHead)} onChange={(startHead) => setLine({ startHead })} />
                <HeadField label="End" end="end" value={shared(lines, (l) => l.endHead)} onChange={(endHead) => setLine({ endHead })} />
              </>
            )}
          </div>
        </Control>
      )}
      {typographic.length > 0 && (
        <Control label="Typography" icon={<CaseSensitive size={18} />}><TypographyFields value={typographic[0]} onChange={setType} /></Control>
      )}
      <Control label="Opacity and thickness" icon={<Blend size={16} />}>
        <div className="w-52 space-y-3">
          <Slider label="Opacity" min={0.1} max={1} step={0.05} value={shared(selected, (el) => el.opacity) ?? 1} format={(v) => `${Math.round(v * 100)}%`}
            onChange={(opacity) => engine.updateSelection('Change opacity', (el) => ({ ...el, opacity }), 'opacity')} />
          {strokes.length > 0 && (
            <Slider label="Ink thickness" min={0.5} max={80} step={0.5} value={shared(strokes, (s) => s.size) ?? strokes[0].size} format={(v) => `${Math.round(v * 10) / 10}`}
              onChange={(size) => engine.updateSelection('Change thickness', (el) => (el.type === 'stroke' ? { ...el, size } : el), 'thickness')} />
          )}
        </div>
      </Control>
      <PanelDivider />
    </>
  );
}
