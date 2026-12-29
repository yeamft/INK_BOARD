import { Copy, Download, Ellipsis, FolderInput, LogOut, PencilLine, RotateCcw, SquareArrowOutUpRight, Star, Trash2, UserPlus } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
import { Menu, MenuContent, MenuItem, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuSub, MenuTrigger } from '@/components/ui/dropdown-menu';
import { account } from '@/services/repository';
import { allows, type BoardMeta } from '@/types/document';
import { Confirm, NamePrompt } from './prompts';
import { boardActions, useFolders } from './queries';

const ShareDialog = lazy(() => import('@/features/sharing/share-dialog').then((m) => ({ default: m.ShareDialog })));

/** Every action for one board. Image and PDF export live in the editor, where they can be previewed. */
export function BoardMenu({ board }: { board: BoardMeta }) {
  const navigate = useNavigate();
  const { data: folders = [] } = useFolders();
  const [dialog, setDialog] = useState<'rename' | 'purge' | 'share' | 'leave' | null>(null);
  return (
    <>
      <Menu modal={false}>
        <MenuTrigger asChild><Button size="sm" aria-label={`Actions for ${board.name}`}><Ellipsis size={16} /></Button></MenuTrigger>
        <MenuContent align="end">
          {board.deletedAt !== null ? (
            <>
              <MenuItem icon={<RotateCcw />} onSelect={() => void boardActions.restore(board.id)}>Restore</MenuItem>
              <MenuItem icon={<Trash2 />} onSelect={() => setDialog('purge')}>Delete forever…</MenuItem>
            </>
          ) : (
            <>
              <MenuItem icon={<SquareArrowOutUpRight />} onSelect={() => void navigate({ to: '/board/$boardId', params: { boardId: board.id } })}>Open</MenuItem>
              {allows(board.role, 'editor') && <MenuItem icon={<PencilLine />} onSelect={() => setDialog('rename')}>Rename…</MenuItem>}
              {account && allows(board.role, 'admin') && <MenuItem icon={<UserPlus />} onSelect={() => setDialog('share')}>Share…</MenuItem>}
              <MenuItem icon={<Copy />} onSelect={() => void boardActions.duplicate(board.id)}>Duplicate</MenuItem>
              <MenuItem icon={<Star />} onSelect={() => void boardActions.setFavorite(board.id, !board.favorite)}>{board.favorite ? 'Remove from favorites' : 'Add to favorites'}</MenuItem>
              {folders.length > 0 && (
                <MenuSub label="Move to folder" icon={<FolderInput />}>
                  <MenuRadioGroup value={board.folderId ?? ''} onValueChange={(v) => void boardActions.move(board.id, v || null)}>
                    <MenuRadioItem value="">No folder</MenuRadioItem>
                    {folders.map((f) => <MenuRadioItem key={f.id} value={f.id}>{f.name}</MenuRadioItem>)}
                  </MenuRadioGroup>
                </MenuSub>
              )}
              <MenuItem icon={<Download />} onSelect={() => void boardActions.download(board.id)}>Export .inkflow file</MenuItem>
              <MenuSeparator />
              {board.role === 'owner'
                ? <MenuItem icon={<Trash2 />} onSelect={() => void boardActions.trash(board)}>Move to trash</MenuItem>
                : <MenuItem icon={<LogOut />} onSelect={() => setDialog('leave')}>Leave board…</MenuItem>}
            </>
          )}
        </MenuContent>
      </Menu>
      {dialog === 'rename' && <NamePrompt title="Rename board" description="Choose a name you will recognize later." initial={board.name} submit="Rename" onSubmit={(name) => void boardActions.rename(board.id, name)} onClose={() => setDialog(null)} />}
      {dialog === 'share' && <Suspense><ShareDialog boardId={board.id} name={board.name} onClose={() => setDialog(null)} /></Suspense>}
      {dialog === 'leave' && <Confirm title="Leave this board?" description={`“${board.name}” disappears from your boards. ${board.ownerName} can share it with you again.`} confirm="Leave board" onConfirm={() => void boardActions.purge([board.id])} onClose={() => setDialog(null)} />}
      {dialog === 'purge' && <Confirm title="Delete this board forever?" description={`“${board.name}” and its content will be gone. This cannot be undone.`} confirm="Delete forever" onConfirm={() => void boardActions.purge([board.id])} onClose={() => setDialog(null)} />}
    </>
  );
}
