import { Menu, MenuContent, MenuSeparator, MenuTrigger } from '@/components/ui/dropdown-menu';
import { useEditor } from '@/stores/editor-store';
import { useSession } from './session-context';
import { ActionItem } from './top-bar';
import { returnFocus } from './return-focus';

export function EditorContextMenu() {
  const { engine } = useSession();
  const at = useEditor((s) => s.menuAt);
  const locked = useEditor((s) => s.selected.some((el) => el.locked));
  const hasFrame = useEditor((s) => s.selected.some((el) => el.type === 'frame'));
  const hasSelection = useEditor((s) => s.selected.length > 0);
  if (!at) return null;
  return (
    <Menu open modal={false} onOpenChange={(open) => !open && useEditor.setState({ menuAt: null })}>
      <MenuTrigger className="pointer-events-none fixed size-0" style={{ left: at.x, top: at.y }} tabIndex={-1} aria-hidden />
      <MenuContent align="start" sideOffset={2} onCloseAutoFocus={returnFocus(engine)}>
        {hasSelection ? (
          <>
            {['cut', 'copy', 'paste', 'duplicate'].map((id) => <ActionItem key={id} id={id} />)}
            <MenuSeparator />
            {['group', 'ungroup', 'front', 'forward', 'backward', 'back', 'flip.h', 'flip.v'].map((id) => <ActionItem key={id} id={id} />)}
            <MenuSeparator />
            <ActionItem id={locked ? 'unlock' : 'lock'} />
            {hasFrame && <ActionItem id="dissolveFrame" />}
            <ActionItem id="zoomSelection" />
            <ActionItem id="delete" />
          </>
        ) : ['paste', 'image', 'selectAll', 'zoomFit', 'zoomReset', 'focusMode'].map((id) => <ActionItem key={id} id={id} />)}
      </MenuContent>
    </Menu>
  );
}
