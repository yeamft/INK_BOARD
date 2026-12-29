import { Link, Outlet, useLocation } from '@tanstack/react-router';
import { Clock, FolderClosed, FolderPlus, House, LayoutTemplate, Menu as MenuIcon, Plus, Settings, SquarePen, Star, Trash2, Users, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Logo } from '@/components/layout/logo';
import { Button } from '@/components/ui/button';
import { AccountMenu } from '@/features/account/account-menu';
import { account } from '@/services/repository';
import { cn } from '@/utils/cn';
import { NamePrompt } from './prompts';
import { boardActions, useCreateBoard, useFolders } from './queries';

const PLACES = [
  { to: '/', label: 'Home', icon: House }, { to: '/recent', label: 'Recent', icon: Clock }, { to: '/boards', label: 'My boards', icon: SquarePen },
  ...(account ? [{ to: '/shared', label: 'Shared with me', icon: Users }] as const : []),
  { to: '/favorites', label: 'Favorites', icon: Star }, { to: '/templates', label: 'Templates', icon: LayoutTemplate },
] as const;
const UTILITIES = [{ to: '/trash', label: 'Trash', icon: Trash2 }, { to: '/settings', label: 'Settings', icon: Settings }] as const;

const link = 'flex h-8 items-center gap-2.5 rounded-lg px-2.5 font-medium text-muted hover:bg-hover hover:text-fg';
const active = { className: 'bg-primary-soft text-primary-fg hover:bg-primary-soft hover:text-primary-fg' };
const Label = ({ icon: Icon, text }: { icon: LucideIcon; text: string }) => <><Icon size={16} className="shrink-0" /><span className="truncate">{text}</span></>;

export function WorkspaceLayout() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  return (
    <div className="flex h-full flex-col bg-surface md:flex-row">
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-3 md:hidden">
        <Button aria-label="Open navigation" aria-expanded={open} onClick={() => setOpen(true)}><MenuIcon size={18} /></Button>
        <Logo /><span className="text-[15px] font-semibold">InkFlow</span>
      </div>
      {open && <div className="fixed inset-0 z-30 bg-black/25 md:hidden" onClick={() => setOpen(false)} />}
      <Sidebar open={open} />
      <main className="min-w-0 flex-1 overflow-y-auto"><div className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-8"><Outlet /></div></main>
    </div>
  );
}

function Sidebar({ open }: { open: boolean }) {
  const create = useCreateBoard();
  const { data: folders = [] } = useFolders();
  const [naming, setNaming] = useState(false);
  return (
    <nav aria-label="Workspace" className={cn('fixed inset-y-0 left-0 z-40 flex w-60 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-line bg-surface p-3 md:visible md:static md:w-56 md:translate-x-0', open ? 'translate-x-0' : 'invisible -translate-x-full')}>
      <Link to="/" className="mb-3 flex items-center gap-2 px-2 pt-1 text-[15px] font-semibold"><Logo /> InkFlow</Link>
      <Button variant="primary" size="md" className="mb-3" disabled={create.isPending} onClick={() => create.mutate({ name: 'Untitled board' })}><Plus size={16} />New board</Button>
      {PLACES.map((p) => <Link key={p.to} to={p.to} className={link} activeProps={active} activeOptions={{ exact: true }}><Label icon={p.icon} text={p.label} /></Link>)}
      <div className="mt-4 mb-0.5 flex items-center justify-between pl-2.5 text-xs text-muted">
        Folders
        <Button size="sm" className="size-7" aria-label="New folder" title="New folder" onClick={() => setNaming(true)}><FolderPlus size={14} /></Button>
      </div>
      {folders.map((f) => <Link key={f.id} to="/folder/$folderId" params={{ folderId: f.id }} className={cn(link, 'shrink-0')} activeProps={active}><Label icon={FolderClosed} text={f.name} /></Link>)}
      <div className="mt-auto space-y-0.5 pt-4">
        {UTILITIES.map((p) => <Link key={p.to} to={p.to} className={link} activeProps={active}><Label icon={p.icon} text={p.label} /></Link>)}
        <AccountMenu />
      </div>
      {naming && <NamePrompt title="New folder" description="Group related boards together." submit="Create folder" onSubmit={(name) => void boardActions.createFolder(name)} onClose={() => setNaming(false)} />}
    </nav>
  );
}
