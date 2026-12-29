import { Link } from '@tanstack/react-router';
import { Star } from 'lucide-react';
import type { ReactNode } from 'react';
import type { BoardMeta } from '@/types/document';
import { cn } from '@/utils/cn';
import { formatRelative } from '@/utils/relative-time';
import { BoardMenu } from './board-menu';
import { boardActions, useThumbnail } from './queries';

function Thumbnail({ board }: { board: BoardMeta }) {
  const url = useThumbnail(board);
  return <span className="block aspect-[8/5] w-full bg-canvas">{url && <img src={url} alt="" draggable={false} className="size-full object-cover" />}</span>;
}

/** Boards in the trash cannot be opened, so they are not links. */
function Opener({ board, className, children }: { board: BoardMeta; className: string; children: ReactNode }) {
  return board.deletedAt === null
    ? <Link to="/board/$boardId" params={{ boardId: board.id }} aria-label={`Open ${board.name}`} className={className}>{children}</Link>
    : <span className={cn(className, 'opacity-60')}>{children}</span>;
}

function FavoriteToggle({ board, className }: { board: BoardMeta; className?: string }) {
  if (board.deletedAt !== null) return null;
  const label = board.favorite ? `Remove ${board.name} from favorites` : `Add ${board.name} to favorites`;
  return (
    <button type="button" aria-label={label} aria-pressed={board.favorite} title={board.favorite ? 'Remove from favorites' : 'Add to favorites'} onClick={() => void boardActions.setFavorite(board.id, !board.favorite)}
      className={cn('grid size-8 place-items-center rounded-lg text-muted hover:text-fg', className)}>
      <Star size={15} className={board.favorite ? 'fill-warning text-warning' : ''} />
    </button>
  );
}

const when = (board: BoardMeta): string => (board.deletedAt !== null ? `Deleted ${formatRelative(board.deletedAt)}` : `${board.ownerName ? `${board.ownerName}, edited` : 'Edited'} ${formatRelative(board.updatedAt)}`);

export function BoardCard({ board }: { board: BoardMeta }) {
  return (
    <article aria-label={board.name} className="group relative">
      <Opener board={board} className="block overflow-hidden rounded-xl border border-line transition-colors hover:border-primary"><Thumbnail board={board} /></Opener>
      <FavoriteToggle board={board} className={cn('absolute top-1.5 right-1.5 bg-surface/90', !board.favorite && 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100')} />
      <div className="mt-1.5 flex items-center gap-1">
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-medium" title={board.name}>{board.name}</h3>
          <p className="truncate text-xs text-muted">{when(board)}</p>
        </div>
        <BoardMenu board={board} />
      </div>
    </article>
  );
}

export function BoardRow({ board }: { board: BoardMeta }) {
  return (
    <article aria-label={board.name} className="flex items-center gap-3 border-b border-line py-2">
      <Opener board={board} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg">
        <span className="w-16 shrink-0 overflow-hidden rounded-md border border-line"><Thumbnail board={board} /></span>
        <span className="min-w-0 truncate font-medium">{board.name}</span>
      </Opener>
      <span className="hidden w-40 shrink-0 text-xs text-muted sm:block">{when(board)}</span>
      <FavoriteToggle board={board} />
      <BoardMenu board={board} />
    </article>
  );
}
