import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { writeInkflow } from '@/services/board-file';
import { assetsOf } from '@/services/board-repository';
import { queryClient, repository } from '@/services/repository';
import { useTheme } from '@/services/theme';
import { boardThumbnails } from '@/services/thumbnails';
import { toast } from '@/stores/toast-store';
import type { BoardMeta } from '@/types/document';
import { downloadBlob, safeFilename } from '@/utils/download';
import { createId } from '@/utils/id';

export const useBoards = () => useQuery({ queryKey: ['boards'], queryFn: () => repository.listBoards() });
export const useFolders = () => useQuery({ queryKey: ['folders'], queryFn: () => repository.listFolders() });

/** Object URL of the board's preview for the current theme. */
export function useThumbnail({ id, updatedAt }: BoardMeta): string | null {
  const theme = useTheme();
  const { data } = useQuery({
    queryKey: ['thumbnail', id, updatedAt], queryFn: () => boardThumbnails(repository, id), placeholderData: keepPreviousData, staleTime: Infinity,
  });
  const blob = data?.[theme];
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) return setUrl(null);
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}

const refresh = (): Promise<void> => queryClient.invalidateQueries({ queryKey: ['boards'] });

async function attempt(action: Promise<unknown>): Promise<void> {
  try {
    await action;
  } catch (error) {
    console.error(error);
    toast(error instanceof Error ? error.message : 'That did not work. Try again.', { tone: 'danger' });
  }
  await Promise.all([refresh(), queryClient.invalidateQueries({ queryKey: ['folders'] })]);
}

export const boardActions = {
  rename: (id: string, name: string) => attempt(repository.updateBoard(id, { name: name.trim().slice(0, 120) || 'Untitled board' })),
  setFavorite: (id: string, favorite: boolean) => attempt(repository.updateBoard(id, { favorite })),
  move: (id: string, folderId: string | null) => attempt(repository.updateBoard(id, { folderId })),
  duplicate: (id: string) => attempt(repository.duplicateBoard(id)),
  restore: (id: string) => attempt(repository.updateBoard(id, { deletedAt: null })),
  trash: async (board: BoardMeta) => {
    await attempt(repository.updateBoard(board.id, { deletedAt: Date.now() }));
    toast(`“${board.name}” moved to trash.`, { action: { label: 'Undo', run: () => void boardActions.restore(board.id) } });
  },
  /** Saves the whole board as a file, without opening it. */
  download: (id: string) => attempt((async () => {
    const board = await repository.load(id);
    if (!board) throw new Error('This board no longer exists.');
    const { name, background } = board.meta;
    downloadBlob(await writeInkflow(assetsOf(repository, id), { name, background, elements: board.elements }), `${safeFilename(name)}.inkflow`);
  })()),
  purge: (ids: readonly string[]) => attempt(repository.purgeBoards(ids)),
  createFolder: (name: string) => attempt(repository.putFolder({ id: createId(), name: name.trim().slice(0, 60) })),
  renameFolder: (id: string, name: string) => attempt(repository.putFolder({ id, name: name.trim().slice(0, 60) })),
  deleteFolder: (id: string) => attempt(repository.deleteFolder(id)),
};

/** Creates a board and opens it. */
export function useCreateBoard() {
  const navigate = useNavigate();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: Parameters<typeof repository.createBoard>[0]) => repository.createBoard(input),
    onSuccess: (board) => {
      void client.invalidateQueries({ queryKey: ['boards'] });
      void navigate({ to: '/board/$boardId', params: { boardId: board.id } });
    },
    onError: () => toast('The board could not be created. This browser may be out of storage.', { tone: 'danger' }),
  });
}
