import { Link } from '@tanstack/react-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { watchBoard } from '@/services/cloud/runtime';
import { account, incoming, queryClient, repository, sync } from '@/services/repository';
import { useEditor } from '@/stores/editor-store';
import { Editor } from './editor';
import { EditorSession, type OpenResult } from './session';
import { SessionContext } from './session-context';

type State = { readonly status: 'loading' | 'failed' } | { readonly status: OpenResult; readonly session: EditorSession };

export function EditorPage({ boardId }: { boardId: string }) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const session = new EditorSession(repository, queryClient, boardId, { incoming, fetchMissing: async () => sync?.run() });
    const unwatch = watchBoard();
    let active = true;
    session.ready.then(
      (status) => active && setState({ status, session }),
      (error: unknown) => {
        console.error('InkFlow could not open the board', error);
        if (active) setState({ status: 'failed' });
      },
    );
    // Lets tests and benchmarks drive the engine directly.
    if (sessionStorage.getItem('inkflow:debug')) Object.assign(window, { inkflow: session.engine });
    return () => {
      active = false;
      unwatch();
      session.dispose();
    };
  }, [boardId, attempt]);

  const gone = useEditor((s) => s.gone);
  if (gone) return <Notice title="This board is no longer available" text="It was deleted, or its owner stopped sharing it with you." />;
  switch (state.status) {
    case 'loading': return null;
    case 'ready': return <SessionContext value={state.session}><DocumentTitle /><Editor /></SessionContext>;
    case 'trashed': return (
      <Notice title="This board is in the trash" text="Restore it to keep working on it.">
        <Button variant="primary" size="md" onClick={() => void repository.updateBoard(boardId, { deletedAt: null }).then(() => {
          setState({ status: 'loading' });
          setAttempt((n) => n + 1);
        })}>Restore board</Button>
      </Notice>
    );
    case 'missing': return <Notice title="This board does not exist" text={account ? 'It may have been deleted, or it has not been shared with you.' : 'It may have been deleted, or it belongs to an account. Boards made without an account stay on the device where you made them.'}>
        {!account && <Link to="/sign-in" search={{ next: `/board/${boardId}` }} className="inline-flex h-9 items-center rounded-lg bg-primary px-3 font-medium text-white hover:bg-primary-hover">Sign in</Link>}
      </Notice>;
    case 'failed': return (
      <Notice title="Your board could not be opened" text="InkFlow keeps boards in this browser’s storage, which is unavailable. Private windows and blocked site data can cause this.">
        <Button variant="primary" size="md" onClick={() => location.reload()}>Try again</Button>
      </Notice>
    );
  }
}

function DocumentTitle() {
  return <title>{`${useEditor((s) => s.boardName)} · InkFlow`}</title>;
}

const Notice = ({ title, text, children }: { title: string; text: string; children?: ReactNode }) => (
  <div className="grid h-full place-items-center p-6 text-center">
    <div className="max-w-sm">
      <h1 className="text-lg font-semibold">{title}</h1>
      <p className="mt-1.5 mb-4 text-muted">{text}</p>
      <div className="flex justify-center gap-2">
        {children}
        <Link to="/" className="inline-flex h-9 items-center rounded-lg border border-line px-3 font-medium hover:bg-hover">All boards</Link>
      </div>
    </div>
  </div>
);
