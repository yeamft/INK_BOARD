import { FloatingPanel, PanelDivider } from '@/components/layout/floating-panel';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/tooltip';
import { SHAPE_LABELS, ShapeIcon } from '@/features/shapes/shape-icon';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useEditor } from '@/stores/editor-store';
import { usePreferences } from '@/stores/preferences-store';
import type { ToolId } from '@/types/tools';
import { formatShortcut } from '@/utils/platform';
import { action, runAction } from './actions';
import { useEngine, useSession } from './session-context';
import { ToolTray } from './tool-tray';

const GROUPS: readonly (readonly ToolId[])[] = [['select', 'lasso', 'hand'], ['pen', 'highlighter', 'eraser'], ['text', 'sticky', 'shape', 'line', 'arrow', 'frame']];

export function ToolRail() {
  const tool = useEditor((s) => s.tool);
  return (
    <div className="pointer-events-none absolute inset-x-2 bottom-2 z-10 flex flex-col-reverse items-center gap-2 pb-[env(safe-area-inset-bottom)] md:inset-x-auto md:inset-y-0 md:left-3 md:flex-row md:pb-0">
      <FloatingPanel aria-label="Tools" className="max-w-full overflow-x-auto [scrollbar-width:none] md:max-h-[calc(100dvh-136px)] md:flex-col md:overflow-x-hidden md:overflow-y-auto">
        {GROUPS.map((group, i) => (
          <div key={i} className="contents">
            {i > 0 && <PanelDivider className="mx-0.5 md:mx-0 md:my-0.5 md:h-px md:w-5" />}
            {group.map((id) => <ToolButton key={id} id={id} active={id === tool} />)}
            {i === GROUPS.length - 1 && <ImportButton />}
          </div>
        ))}
      </FloatingPanel>
      <ToolTray tool={tool} />
    </div>
  );
}

function ImportButton() {
  const session = useSession();
  const wide = useMediaQuery('(min-width: 768px)');
  const { icon: Icon, label, keys } = action('image');
  return (
    <Tooltip label={label} shortcut={formatShortcut(keys![0])} side={wide ? 'right' : 'top'}>
      <Button aria-label="Add image or PDF" onClick={() => runAction('image', session)}><Icon size={18} strokeWidth={1.8} /></Button>
    </Tooltip>
  );
}

function ToolButton({ id, active }: { id: ToolId; active: boolean }) {
  const engine = useEngine();
  const wide = useMediaQuery('(min-width: 768px)');
  const kind = usePreferences((s) => s.styles.shape.kind);
  const ink = usePreferences((s) => (id === 'pen' || id === 'highlighter' ? s.styles[id].color : null));
  const isShape = id === 'shape';
  const label = isShape ? SHAPE_LABELS[kind] : action(`tool.${id}`).label;
  const keys = isShape ? (kind === 'ellipse' ? 'o' : kind === 'rectangle' ? 'r' : undefined) : action(`tool.${id}`).keys?.[0];
  const Icon = isShape ? null : action(`tool.${id}`).icon;
  return (
    <Tooltip label={label} shortcut={keys && formatShortcut(keys)} side={wide ? 'right' : 'top'}>
      <Button aria-label={isShape ? 'Shapes' : label} aria-pressed={active} active={active} onClick={() => engine.setTool(id)} className="relative">
        {Icon ? <Icon size={18} strokeWidth={1.8} /> : <ShapeIcon kind={kind} size={20} />}
        {/* Shows what each pen is loaded with without opening it. */}
        {ink && <span aria-hidden className="absolute bottom-1 h-[3px] w-4 rounded-full" style={{ background: ink === 'auto' ? 'var(--fg)' : ink }} />}
      </Button>
    </Tooltip>
  );
}
