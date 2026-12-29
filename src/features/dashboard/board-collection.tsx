import { LayoutGrid, List, Search } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Segmented } from '@/components/ui/segmented';
import { Select } from '@/components/ui/select';
import { usePreferences } from '@/stores/preferences-store';
import type { BoardMeta } from '@/types/document';
import { BoardCard, BoardRow } from './board-item';

type Sort = ReturnType<typeof usePreferences.getState>['boardSort'];

const COMPARE: Record<Sort, (a: BoardMeta, b: BoardMeta) => number> = {
  opened: (a, b) => b.lastOpenedAt - a.lastOpenedAt,
  edited: (a, b) => b.updatedAt - a.updatedAt,
  created: (a, b) => b.createdAt - a.createdAt,
  name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
};

export function sortBoards(boards: readonly BoardMeta[], sort: Sort, query = ''): BoardMeta[] {
  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return boards.filter((b) => words.every((w) => b.name.toLocaleLowerCase().includes(w))).sort(COMPARE[sort]);
}

export function BoardGrid({ boards }: { boards: readonly BoardMeta[] }) {
  const view = usePreferences((s) => s.boardView);
  return view === 'grid'
    ? <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-x-4 gap-y-6">{boards.map((b) => <BoardCard key={b.id} board={b} />)}</div>
    : <div className="border-t border-line">{boards.map((b) => <BoardRow key={b.id} board={b} />)}</div>;
}

/** Searchable, sortable set of boards. `empty` shows when there is nothing to search. */
export function BoardCollection({ boards, empty, fixedSort }: { boards: readonly BoardMeta[]; empty: ReactNode; fixedSort?: Sort }) {
  const { boardView, boardSort, set } = usePreferences();
  const [query, setQuery] = useState('');
  const results = sortBoards(boards, fixedSort ?? boardSort, query);
  if (boards.length === 0) return <div className="rounded-xl border border-dashed border-line px-6 py-14 text-center text-muted">{empty}</div>;
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <label className="flex h-8 min-w-40 flex-1 items-center gap-2 rounded-lg border border-line px-2.5 focus-within:border-primary sm:max-w-72">
          <Search size={14} className="text-muted" />
          <input type="search" aria-label="Search boards" placeholder="Search boards" value={query} onChange={(e) => setQuery(e.target.value)} className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted" />
        </label>
        <div className="ml-auto flex items-center gap-2">
          {!fixedSort && (
            <Select label="Sort by" value={boardSort} onChange={(v) => set({ boardSort: v })} options={[
              { value: 'opened', label: 'Last opened' }, { value: 'edited', label: 'Last edited' }, { value: 'created', label: 'Date created' }, { value: 'name', label: 'Name' },
            ]} />
          )}
          <Segmented label="Layout" value={boardView} onChange={(v) => set({ boardView: v })}
            options={[{ value: 'grid', label: 'Grid view', content: <LayoutGrid size={14} /> }, { value: 'list', label: 'List view', content: <List size={14} /> }]} />
        </div>
      </div>
      {results.length > 0 ? <BoardGrid boards={results} /> : <p className="py-10 text-center text-muted">No board matches “{query}”.</p>}
    </>
  );
}
