import { QueryClient } from '@tanstack/react-query';
import { toast } from '@/stores/toast-store';
import { Emitter } from '@/utils/emitter';
import { CloudApi } from './cloud/api';
import type { User } from './cloud/contract';
import { SyncEngine, type Exclusive } from './cloud/sync-engine';
import type { Merged } from './cloud/sync-store';
import { IdbRepository } from './idb-repository';

const ACCOUNT = 'inkflow:account';

function storedAccount(): User | null {
  try {
    return JSON.parse(localStorage.getItem(ACCOUNT) ?? 'null') as User | null;
  } catch {
    return null;
  }
}

/** Takes effect with the next page load, when storage is chosen again. */
export function rememberAccount(user: User | null): void {
  if (user) localStorage.setItem(ACCOUNT, JSON.stringify(user));
  else localStorage.removeItem(ACCOUNT);
}

/**
 * Whose boards this page works with; `null` without an account. Remembered on
 * the device so boards open offline. The server alone decides what is allowed.
 */
export const account = storedAccount();
export const api = new CloudApi();

/** Every account has its own database, so people sharing a computer never see each other's boards. */
const name = account ? `inkflow-${account.id}` : 'inkflow';

/** Content that changed in storage without this tab's doing: from the server or another tab. */
export const incoming = new Emitter<{ merged: Merged; workspace: void }>();
type Message = { readonly type: 'merged'; readonly payload: Merged } | { readonly type: 'workspace' };
const channel = new BroadcastChannel(name);
channel.onmessage = ({ data }: MessageEvent<Message>) => {
  if (data.type === 'merged') incoming.emit('merged', data.payload);
  else incoming.emit('workspace', undefined);
};
const tell = (message: Message): void => channel.postMessage(message);

const onBlocked = (): void => toast('InkFlow was updated. Close its other tabs to continue.', { tone: 'danger' });
const onSaved = (boardId: string, ids: readonly string[]): void => tell({ type: 'merged', payload: { boardId, ids } });

let requestSync: () => void = () => {};
export const onSyncNeeded = (handler: () => void): void => { requestSync = handler; };

export const repository = new IdbRepository(name, {
  onBlocked, onSaved,
  cloud: account ? { changed: () => requestSync(), download: (boardId, id) => api.getAsset(boardId, id) } : undefined,
});

const oneTab: Exclusive = (work) => (navigator.locks ? navigator.locks.request(`sync-${name}`, work) : work());
export const sync = account ? new SyncEngine(repository, api, oneTab) : null;
sync?.events.on('merged', (payload) => {
  incoming.emit('merged', payload);
  tell({ type: 'merged', payload });
});
sync?.events.on('workspace', () => {
  incoming.emit('workspace', undefined);
  tell({ type: 'workspace' });
});

/** Boards made on this device without an account. */
export const guestRepository = (): IdbRepository => new IdbRepository('inkflow');

export const queryClient = new QueryClient({
  defaultOptions: {
    // Data is local, so queries must also run while the device is offline.
    queries: { networkMode: 'always', retry: 1 },
    mutations: { networkMode: 'always' },
  },
});
