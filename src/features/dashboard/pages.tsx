import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { GuestImport } from '@/features/account/guest-import';
import { TEMPLATES } from '@/features/templates/catalog';
import { TemplateCard } from '@/features/templates/templates-page';
import { account } from '@/services/repository';
import { BoardCollection, BoardGrid, sortBoards } from './board-collection';
import { PageHeader } from './page-header';
import { Confirm, NamePrompt } from './prompts';
import { boardActions, useBoards, useCreateBoard, useFolders } from './queries';

const STARTERS = ['blank', 'notebook', 'mind-map', 'flowchart', 'kanban'];

/** `null` while loading, so pages do not flash their empty state. */
function useActiveBoards() {
  const { data, isError } = useBoards();
  if (isError) throw new Error('InkFlow could not read its storage in this browser.');
  return data ? data.filter((b) => b.deletedAt === null) : null;
}

function NewBoardButton({ folderId = null }: { folderId?: string | null }) {
  const create = useCreateBoard();
  return <Button variant="primary" size="md" disabled={create.isPending} onClick={() => create.mutate({ name: 'Untitled board', folderId })}><Plus size={16} />New board</Button>;
}

function greeting(hour: number): string {
  return hour < 5 ? 'Good evening' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

export function HomePage() {
  const boards = useActiveBoards();
  if (!boards) return null;
  const recent = sortBoards(boards, 'opened').slice(0, 8);
  const favorites = sortBoards(boards.filter((b) => b.favorite), 'opened').slice(0, 4);
  return (
    <>
      <title>InkFlow</title>
      <PageHeader title={greeting(new Date().getHours())} text={boards.length === 0 ? 'Start with an empty canvas or a template.' : 'Pick up where you left off.'}><NewBoardButton /></PageHeader>
      <GuestImport />
      <Section title="Start from" to="/templates" more="All templates">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-4">
          {TEMPLATES.filter((t) => STARTERS.includes(t.id)).map((t) => <TemplateCard key={t.id} template={t} />)}
        </div>
      </Section>
      {favorites.length > 0 && <Section title="Favorites" to="/favorites" more="All favorites"><BoardGrid boards={favorites} /></Section>}
      {recent.length > 0 && <Section title="Recently opened" to="/boards" more="All boards"><BoardGrid boards={recent} /></Section>}
    </>
  );
}

function Section({ title, to, more, children }: { title: string; to: '/templates' | '/favorites' | '/boards'; more: string; children: React.ReactNode }) {
  return (
    <section className="mb-9">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        <Link to={to} className="text-muted hover:text-fg">{more}</Link>
      </div>
      {children}
    </section>
  );
}

export function RecentPage() {
  const boards = useActiveBoards();
  return boards && (
    <>
      <title>Recent · InkFlow</title>
      <PageHeader title="Recent"><NewBoardButton /></PageHeader>
      <BoardCollection boards={sortBoards(boards, 'opened').slice(0, 30)} fixedSort="opened" empty="Boards you open will appear here." />
    </>
  );
}

export function BoardsPage() {
  const boards = useActiveBoards();
  return boards && (
    <>
      <title>My boards · InkFlow</title>
      <PageHeader title="My boards"><NewBoardButton /></PageHeader>
      <BoardCollection boards={boards.filter((b) => b.role === 'owner')} empty="You have no boards yet. Create one to start writing." />
    </>
  );
}

export function SharedPage() {
  const boards = useActiveBoards();
  return boards && (
    <>
      <title>Shared with me · InkFlow</title>
      <PageHeader title="Shared with me" />
      <BoardCollection boards={boards.filter((b) => b.role !== 'owner')} empty={`Boards that others share with ${account?.email ?? 'you'} appear here.`} />
    </>
  );
}

export function FavoritesPage() {
  const boards = useActiveBoards();
  return boards && (
    <>
      <title>Favorites · InkFlow</title>
      <PageHeader title="Favorites" />
      <BoardCollection boards={boards.filter((b) => b.favorite)} empty="Star a board to keep it within reach." />
    </>
  );
}

export function FolderPage() {
  const { folderId } = useParams({ from: '/workspace/folder/$folderId' });
  const navigate = useNavigate();
  const boards = useActiveBoards();
  const { data: folders } = useFolders();
  const [dialog, setDialog] = useState<'rename' | 'delete' | null>(null);
  if (!boards || !folders) return null;
  const folder = folders.find((f) => f.id === folderId);
  if (!folder) return <PageHeader title="Folder not found" text="It may have been deleted. Its boards are still in My boards." />;
  return (
    <>
      <title>{`${folder.name} · InkFlow`}</title>
      <PageHeader title={folder.name}>
        <Button variant="outline" size="md" onClick={() => setDialog('rename')}>Rename</Button>
        <Button variant="outline" size="md" onClick={() => setDialog('delete')}>Delete</Button>
        <NewBoardButton folderId={folder.id} />
      </PageHeader>
      <BoardCollection boards={boards.filter((b) => b.folderId === folder.id)} empty="This folder is empty. Move boards here from their menu, or create a new one." />
      {dialog === 'rename' && <NamePrompt title="Rename folder" description="Boards stay where they are." initial={folder.name} submit="Rename" onSubmit={(name) => void boardActions.renameFolder(folder.id, name)} onClose={() => setDialog(null)} />}
      {dialog === 'delete' && (
        <Confirm title={`Delete “${folder.name}”?`} description="Its boards are kept and move back to My boards." confirm="Delete folder" onClose={() => setDialog(null)}
          onConfirm={() => void boardActions.deleteFolder(folder.id).then(() => navigate({ to: '/boards' }))} />
      )}
    </>
  );
}

export function TrashPage() {
  const { data } = useBoards();
  const [confirming, setConfirming] = useState(false);
  if (!data) return null;
  const boards = data.filter((b) => b.deletedAt !== null);
  return (
    <>
      <title>Trash · InkFlow</title>
      <PageHeader title="Trash" text="Boards stay here until you delete them forever.">
        {boards.length > 0 && <Button variant="outline" size="md" onClick={() => setConfirming(true)}>Empty trash</Button>}
      </PageHeader>
      <BoardCollection boards={boards} empty="The trash is empty." />
      {confirming && (
        <Confirm title="Empty the trash?" description={`${boards.length === 1 ? 'One board' : `${boards.length} boards`} will be deleted forever. This cannot be undone.`} confirm="Delete forever"
          onConfirm={() => void boardActions.purge(boards.map((b) => b.id))} onClose={() => setConfirming(false)} />
      )}
    </>
  );
}
