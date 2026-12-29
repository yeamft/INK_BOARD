import { FloatingPanel, PanelDivider } from '@/components/layout/floating-panel';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/tooltip';
import { useEditor } from '@/stores/editor-store';
import { formatShortcut } from '@/utils/platform';
import { runAction } from './actions';
import { useSession } from './session-context';
import { ActionButton } from './top-bar';

export function ZoomBar() {
  const session = useSession();
  const zoom = useEditor((s) => s.zoom);
  return (
    <FloatingPanel aria-label="View" className="absolute right-3 bottom-3 z-10 hidden md:flex">
      <ActionButton id="zoomOut" />
      <Tooltip label="Zoom to 100%" shortcut={formatShortcut('mod+0')} side="top">
        <Button size="md" className="h-8 w-14 px-0 text-xs tabular-nums" aria-label="Zoom level" onClick={() => runAction('zoomReset', session)}>{Math.round(zoom * 100)}%</Button>
      </Tooltip>
      <ActionButton id="zoomIn" />
      <PanelDivider />
      <ActionButton id="zoomFit" />
      <ActionButton id="focusMode" />
      <ActionButton id="help" />
    </FloatingPanel>
  );
}
