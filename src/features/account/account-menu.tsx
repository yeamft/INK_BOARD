import { Link, useNavigate } from '@tanstack/react-router';
import { LogIn, LogOut, UserRound } from 'lucide-react';
import { useState } from 'react';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/components/ui/dropdown-menu';
import { Confirm } from '@/features/dashboard/prompts';
import { signOut, syncBeforeLeaving, useCloud } from '@/services/cloud/runtime';
import { account } from '@/services/repository';
import { toast } from '@/stores/toast-store';
import { Avatar } from './avatar';
import { problemText } from './auth-pages';

/** Sign-in link or account button at the foot of the sidebar. Hidden when there is no server. */
export function AccountMenu() {
  const { available, state, pending } = useCloud();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  if (!account) {
    return available && (
      <Link to="/sign-in" className="mt-2 flex items-center gap-2.5 rounded-lg border border-line px-2.5 py-2 hover:bg-hover">
        <LogIn size={16} className="shrink-0 text-muted" />
        <span><span className="block font-medium">Sign in</span><span className="block text-xs text-muted">Use your boards anywhere</span></span>
      </Link>
    );
  }
  const status = state === 'offline' ? 'Offline' : state === 'signed-out' ? 'Sign in again to sync' : state === 'error' ? 'Some changes are not synced' : pending ? 'Syncing' : 'Synced';
  const leave = (): void => void signOut().catch((error: unknown) => toast(problemText(error), { tone: 'danger' }));
  return (
    <>
      <Menu modal={false}>
        <MenuTrigger className="mt-2 flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left hover:bg-hover data-[state=open]:bg-hover" aria-label={`Account: ${account.name}, ${status}`}>
          <Avatar id={account.id} name={account.name} />
          <span className="min-w-0"><span className="block truncate font-medium">{account.name}</span><span role="status" className="block truncate text-xs text-muted">{status}</span></span>
        </MenuTrigger>
        <MenuContent align="start" side="top">
          <div className="max-w-60 truncate px-2 py-1.5 text-xs text-muted">{account.email}</div>
          {state === 'signed-out' && <MenuItem icon={<LogIn />} onSelect={() => void navigate({ to: '/sign-in' })}>Sign in again</MenuItem>}
          <MenuItem icon={<UserRound />} onSelect={() => void navigate({ to: '/profile' })}>Profile</MenuItem>
          <MenuSeparator />
          <MenuItem icon={<LogOut />} onSelect={() => void syncBeforeLeaving().then((done) => (done ? leave() : setConfirming(true)))}>Sign out</MenuItem>
        </MenuContent>
      </Menu>
      {confirming && (
        <Confirm title="Sign out without uploading?" description="Some changes exist only on this device. Signing out removes them. Stay signed in and reconnect to keep them." confirm="Sign out and lose them"
          onConfirm={leave} onClose={() => setConfirming(false)} />
      )}
    </>
  );
}
