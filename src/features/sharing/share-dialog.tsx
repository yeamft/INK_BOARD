import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Select } from '@/components/ui/select';
import { Avatar } from '@/features/account/avatar';
import { GRANTABLE_ROLES, type GrantableRole, type Member } from '@/services/cloud/contract';
import { account, api, sync } from '@/services/repository';
import type { Role } from '@/types/document';

const LABELS: Record<Role, string> = { owner: 'Owner', admin: 'Admin', editor: 'Can edit', commenter: 'Can view', viewer: 'Can view' };

/** People with access to a board. The server decides what is allowed; this only hides what would be refused. */
export function ShareDialog({ boardId, name, onClose }: { boardId: string; name: string; onClose(): void }) {
  const client = useQueryClient();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<GrantableRole>('editor');
  const queryKey = ['members', boardId];
  const { data: members, error } = useQuery({
    queryKey,
    queryFn: async () => {
      // A board made moments ago has to reach the server before it can be shared.
      await sync?.run();
      return api.members(boardId);
    },
    retry: false,
  });
  const change = useMutation({
    mutationFn: (work: () => Promise<unknown>) => work(),
    onSuccess: () => setEmail(''),
    onSettled: () => client.invalidateQueries({ queryKey }),
  });
  const mine = members?.find((m) => m.userId === account?.id)?.role;
  const roles = GRANTABLE_ROLES.filter((r) => r !== 'admin' || mine === 'owner').map((value) => ({ value, label: LABELS[value] }));
  const editable = (m: Member): boolean => m.role !== 'owner' && m.userId !== account?.id && (m.role !== 'admin' || mine === 'owner');
  const problem = change.error ?? error;
  return (
    <Dialog open onClose={onClose} title={`Share “${name}”`} description="People need an InkFlow account. Their changes reach you within seconds while the board is open.">
      <div className="px-5 pb-5">
        <form className="flex gap-2" onSubmit={(e) => {
          e.preventDefault();
          change.mutate(() => api.invite(boardId, email, role));
        }}>
          <input type="email" required autoFocus aria-label="Email address" placeholder="Email address" value={email} onChange={(e) => setEmail(e.target.value)}
            className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-transparent px-3 outline-none placeholder:text-muted focus:border-primary" />
          <Select label="Access for new person" value={role} options={roles} onChange={setRole} className="[&>select]:h-9" />
          <Button type="submit" variant="primary" size="md" disabled={!members || !email.trim() || change.isPending}>Add</Button>
        </form>
        {problem && <p role="alert" className="mt-2 text-danger">{problem.message}</p>}
        <ul aria-label="People with access" className="mt-4 min-h-10 space-y-1">
          {members?.map((m) => (
            <li key={m.userId} aria-label={m.name} className="flex items-center gap-2.5 py-1">
              <Avatar id={m.userId} name={m.name} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{m.name}{m.userId === account?.id && ' (you)'}</div>
                <div className="truncate text-xs text-muted">{m.email}</div>
              </div>
              {editable(m) ? (
                <>
                  <Select label={`Access for ${m.name}`} value={m.role as GrantableRole} options={roles} onChange={(next) => change.mutate(() => api.setRole(boardId, m.userId, next))} />
                  <Button size="sm" aria-label={`Remove ${m.name}`} title="Remove" disabled={change.isPending} onClick={() => change.mutate(() => api.removeMember(boardId, m.userId))}><X size={15} /></Button>
                </>
              ) : <span className="px-2 text-muted">{LABELS[m.role]}</span>}
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
}
