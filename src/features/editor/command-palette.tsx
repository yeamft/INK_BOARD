import { Search } from 'lucide-react';
import { useState } from 'react';
import { Dialog } from '@/components/ui/dialog';
import { cn } from '@/utils/cn';
import { formatShortcut } from '@/utils/platform';
import { ACTIONS, isEnabled, type Action } from './actions';
import { useSession } from './session-context';

export function CommandPalette({ onClose }: { onClose(): void }) {
  const session = useSession();
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const results = ACTIONS.filter((a) => a.id !== 'palette' && isEnabled(a, session)
    && words.every((w) => `${a.label} ${a.section}`.toLowerCase().includes(w)));
  const current = Math.min(index, results.length - 1);
  const run = (a: Action | undefined): void => {
    if (!a) return;
    onClose();
    // Let this dialog unmount first, in case the action opens another one.
    requestAnimationFrame(() => a.run(session));
  };
  return (
    <Dialog open bare onClose={onClose} title="Command palette" description="Search for a command and press Enter to run it." className="top-[18%] translate-y-0 overflow-hidden">
      <div className="flex items-center gap-2.5 border-b border-line px-4">
        <Search size={16} className="text-muted" />
        <input
          autoFocus role="combobox" aria-expanded aria-controls="palette-results" aria-activedescendant={results[current] && `cmd-${results[current].id}`}
          aria-label="Search commands" placeholder="Search commands" value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIndex(0);
          }}
          onKeyDown={(e) => {
            const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
            if (step && results.length > 0) {
              e.preventDefault();
              const next = (current + step + results.length) % results.length;
              setIndex(next);
              document.getElementById(`cmd-${results[next].id}`)?.scrollIntoView({ block: 'nearest' });
            } else if (e.key === 'Enter') {
              e.preventDefault();
              run(results[current]);
            }
          }}
          className="h-12 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted"
        />
      </div>
      <ul id="palette-results" role="listbox" aria-label="Commands" className="max-h-80 overflow-auto p-1.5">
        {results.map((a, i) => (
          <li key={a.id} id={`cmd-${a.id}`} role="option" aria-selected={i === current} onPointerMove={() => setIndex(i)} onClick={() => run(a)}
            className={cn('flex h-9 cursor-pointer items-center gap-3 rounded-lg px-2.5', i === current && 'bg-hover')}>
            <a.icon size={16} className="text-muted" />
            <span className="flex-1">{a.label}</span>
            {a.keys && <kbd className="font-sans text-xs text-muted">{formatShortcut(a.keys[0])}</kbd>}
          </li>
        ))}
        {results.length === 0 && <li className="px-3 py-6 text-center text-muted">No command matches “{query}”.</li>}
      </ul>
    </Dialog>
  );
}
