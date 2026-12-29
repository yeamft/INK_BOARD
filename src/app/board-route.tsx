import { useParams } from '@tanstack/react-router';
import { EditorPage } from '@/features/editor/editor-page';

export function BoardRoute() {
  const { boardId } = useParams({ from: '/board/$boardId' });
  return <EditorPage key={boardId} boardId={boardId} />;
}
