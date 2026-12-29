import { Ban, Blend, CaseSensitive, Eraser, Scissors, SlidersHorizontal, Spline, SquareDashed } from 'lucide-react';
import { m } from 'framer-motion';
import type { ReactNode } from 'react';
import { FloatingPanel, PanelDivider } from '@/components/layout/floating-panel';
import { Button } from '@/components/ui/button';
import { ColorSwatches, FILL_COLORS, HIGHLIGHT_COLORS, INK_COLORS, STICKY_COLORS, swatchStyle } from '@/components/ui/color-swatches';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Slider } from '@/components/ui/slider';
import { Tooltip } from '@/components/ui/tooltip';
import { BRUSH_SPECS } from '@/engine/ink/brushes';
import { InkSettings } from '@/features/drawing/ink-settings';
import { SHAPE_OPTIONS, ShapeIcon } from '@/features/shapes/shape-icon';
import { DashField, HeadField, WidthField } from '@/features/shapes/stroke-fields';
import { TypographyFields } from '@/features/text/text-fields';
import { useMediaQuery } from '@/hooks/use-media-query';
import { usePreferences } from '@/stores/preferences-store';
import type { Color } from '@/types/document';
import type { EraserMode, ToolId } from '@/types/tools';
import { useEngine } from './session-context';
import { returnFocus } from './return-focus';

/** The active tool's options, docked beside the rail (above it on phones). */
export function ToolTray({ tool }: { tool: ToolId }) {
  const content = trayFor(tool);
  if (!content) return null;
  return (
    <m.div key={tool} initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.12 }} className="max-w-full">
      <FloatingPanel aria-label="Tool options" className="max-w-full overflow-x-auto md:flex-col md:overflow-visible">{content}</FloatingPanel>
    </m.div>
  );
}

function trayFor(tool: ToolId): ReactNode {
  switch (tool) {
    case 'pen': case 'highlighter': return <InkTray slot={tool} />;
    case 'eraser': return <EraserTray />;
    case 'shape': return <ShapeTray />;
    case 'line': case 'arrow': return <LineTray arrow={tool === 'arrow'} />;
    case 'text': return <TextTray />;
    case 'sticky': return <StickyTray />;
    default: return null;
  }
}

const TRAY_COLORS = 'flex md:flex-col gap-0.5';
const Divider = () => <PanelDivider className="md:mx-0 md:my-1 md:h-px md:w-5" />;

function TrayPopover({ label, icon, children }: { label: string; icon: ReactNode; children: ReactNode }) {
  const engine = useEngine();
  const wide = useMediaQuery('(min-width: 768px)');
  return (
    <Popover>
      <Tooltip label={label} side={wide ? 'right' : 'top'}>
        <PopoverTrigger asChild><Button size="sm" aria-label={label}>{icon}</Button></PopoverTrigger>
      </Tooltip>
      <PopoverContent side={wide ? 'right' : 'top'} align="start" aria-label={label} className="max-h-[var(--radix-popover-content-available-height)] overflow-auto"
        onCloseAutoFocus={returnFocus(engine)}>
        {children}
      </PopoverContent>
    </Popover>
  );
}

const ColorDot = ({ color }: { color: Color }) => <span style={swatchStyle(color)} className="size-[18px] rounded-full border border-black/10 dark:border-white/20" />;

function InkTray({ slot }: { slot: 'pen' | 'highlighter' }) {
  const style = usePreferences((s) => s.styles[slot]);
  const setStyle = usePreferences((s) => s.setStyle);
  const base = BRUSH_SPECS[style.brush].defaultSize;
  const sizes = [0.5, 1, 1.75, 3].map((k) => Math.round(base * k * 2) / 2);
  return (
    <>
      <TrayPopover label={slot === 'pen' ? 'Pen settings' : 'Highlighter settings'} icon={<SlidersHorizontal size={16} />}>
        <div className="w-60"><InkSettings slot={slot} /></div>
      </TrayPopover>
      <Divider />
      <ColorSwatches label="Ink color" className={TRAY_COLORS} colors={slot === 'pen' ? INK_COLORS : HIGHLIGHT_COLORS} value={style.color} onChange={(color) => setStyle(slot, { color })} />
      <Divider />
      {sizes.map((size, i) => (
        <Button key={size} size="sm" aria-label={`Thickness ${size}`} title={`Thickness ${size}`} aria-pressed={style.size === size} active={style.size === size} onClick={() => setStyle(slot, { size })}>
          <span className="rounded-full bg-current" style={{ width: 4 + i * 4, height: 4 + i * 4 }} />
        </Button>
      ))}
    </>
  );
}

const ERASER_MODES: readonly { mode: EraserMode; label: string; icon: ReactNode }[] = [
  { mode: 'stroke', label: 'Erase whole strokes', icon: <Eraser size={16} /> },
  { mode: 'partial', label: 'Erase parts of strokes', icon: <Scissors size={16} /> },
  { mode: 'object', label: 'Erase any object', icon: <SquareDashed size={16} /> },
];

function EraserTray() {
  const { mode, size } = usePreferences((s) => s.styles.eraser);
  const setStyle = usePreferences((s) => s.setStyle);
  return (
    <>
      {ERASER_MODES.map((o) => (
        <Tooltip key={o.mode} label={o.label} side="right">
          <Button size="sm" aria-label={o.label} aria-pressed={mode === o.mode} active={mode === o.mode} onClick={() => setStyle('eraser', { mode: o.mode })}>{o.icon}</Button>
        </Tooltip>
      ))}
      <Divider />
      <TrayPopover label="Eraser size" icon={<SlidersHorizontal size={16} />}>
        <div className="w-48"><Slider label="Eraser size" value={size} min={8} max={90} step={1} format={(v) => `${v} px`} onChange={(v) => setStyle('eraser', { size: v })} /></div>
      </TrayPopover>
    </>
  );
}

function ShapeTray() {
  const style = usePreferences((s) => s.styles.shape);
  const setStyle = usePreferences((s) => s.setStyle);
  return (
    <>
      {SHAPE_OPTIONS.map((o) => (
        <Tooltip key={o.value} label={o.label} side="right">
          <Button size="sm" aria-label={o.label} aria-pressed={style.kind === o.value} active={style.kind === o.value} onClick={() => setStyle('shape', { kind: o.value })}><ShapeIcon kind={o.value} /></Button>
        </Tooltip>
      ))}
      <Divider />
      <TrayPopover label="Outline color" icon={<span style={{ borderColor: style.stroke === 'auto' ? 'var(--fg)' : style.stroke }} className="size-[18px] rounded-full border-[3px]" />}>
        <ColorSwatches label="Outline color" colors={INK_COLORS} value={style.stroke} onChange={(stroke) => setStyle('shape', { stroke })} />
      </TrayPopover>
      <TrayPopover label="Fill color" icon={style.fill === 'none' ? <Ban size={16} className="text-muted" /> : <ColorDot color={style.fill} />}>
        <ColorSwatches label="Fill color" colors={FILL_COLORS} value={style.fill} onChange={(fill) => setStyle('shape', { fill })} />
      </TrayPopover>
      <TrayPopover label="Outline style" icon={<Blend size={16} />}>
        <div className="space-y-2.5">
          <WidthField value={style.strokeWidth} onChange={(strokeWidth) => setStyle('shape', { strokeWidth })} />
          <DashField value={style.dash} onChange={(dash) => setStyle('shape', { dash })} />
        </div>
      </TrayPopover>
    </>
  );
}

function LineTray({ arrow }: { arrow: boolean }) {
  const style = usePreferences((s) => s.styles.line);
  const setStyle = usePreferences((s) => s.setStyle);
  return (
    <>
      <ColorSwatches label="Line color" className={TRAY_COLORS} colors={INK_COLORS} value={style.color} onChange={(color) => setStyle('line', { color })} />
      <Divider />
      <TrayPopover label="Line style" icon={<Spline size={16} />}>
        <div className="space-y-2.5">
          <WidthField value={style.strokeWidth} onChange={(strokeWidth) => setStyle('line', { strokeWidth })} />
          <DashField value={style.dash} onChange={(dash) => setStyle('line', { dash })} />
          {arrow && (
            <>
              <HeadField label="Start" end="start" value={style.startHead} onChange={(startHead) => setStyle('line', { startHead })} />
              <HeadField label="End" end="end" value={style.endHead} onChange={(endHead) => setStyle('line', { endHead })} />
            </>
          )}
        </div>
      </TrayPopover>
    </>
  );
}

function TextTray() {
  const style = usePreferences((s) => s.styles.text);
  const setStyle = usePreferences((s) => s.setStyle);
  return (
    <>
      <TrayPopover label="Typography" icon={<CaseSensitive size={18} />}><TypographyFields value={style} onChange={(patch) => setStyle('text', patch)} /></TrayPopover>
      <Divider />
      <ColorSwatches label="Text color" className={TRAY_COLORS} colors={INK_COLORS} value={style.textColor} onChange={(textColor) => setStyle('text', { textColor })} />
    </>
  );
}

function StickyTray() {
  const color = usePreferences((s) => s.styles.sticky.color);
  const setStyle = usePreferences((s) => s.setStyle);
  return <ColorSwatches label="Note color" className={TRAY_COLORS} colors={STICKY_COLORS} value={color} onChange={(c) => setStyle('sticky', { color: c })} />;
}
