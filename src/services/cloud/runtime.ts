import { create } from 'zustand';
import { toast } from '@/stores/toast-store';
import { createId } from '@/utils/id';
import { account, api, guestRepository, incoming, onSyncNeeded, queryClient, rememberAccount, repository, sync } from '../repository';
import type { SyncStatus } from './sync-engine';

interface CloudState extends SyncStatus {
  /** Whether a server answered. Without one, InkFlow stays a local app and hides accounts. */
  readonly available: boolean;
}

export const useCloud = create<CloudState>()(() => ({ available: false, state: 'idle', pending: false, message: null }));

const DEBOUNCE = 1000;
/** Until live collaboration exists, open boards ask for news this often. */
const OPEN_BOARD_INTERVAL = 10_000;
const IDLE_INTERVAL = 60_000;

let openBoards = 0;
/** Call while a board is on screen; returns the release function. */
export function watchBoard(): () => void {
  openBoards++;
  void sync?.run();
  return () => { openBoards--; };
}

/** Finds out who is signed in, then keeps syncing. Never throws. */
export async function startCloud(): Promise<void> {
  // Another tab signed in or out: this one now shows the wrong person's boards.
  window.addEventListener('storage', (e) => {
    if (e.key === 'inkflow:account' && (JSON.parse(e.newValue ?? 'null') as { id: string } | null)?.id !== account?.id) location.assign('/');
  });
  incoming.on('merged', () => void queryClient.invalidateQueries({ queryKey: ['boards'] }));
  incoming.on('workspace', () => {
    void queryClient.invalidateQueries({ queryKey: ['boards'] });
    void queryClient.invalidateQueries({ queryKey: ['folders'] });
  });
  if (sync) startSyncing();
  try {
    const user = await api.session();
    useCloud.setState({ available: true });
    if (user && user.id !== account?.id) {
      rememberAccount(user);
      location.reload();
    } else if (user) {
      rememberAccount(user);
    }
  } catch {
    // Offline, or no server at all: local work continues.
  }
}

function startSyncing(): void {
  const engine = sync!;
  let timer = 0;
  let last = 0;
  const run = (): void => {
    window.clearTimeout(timer);
    timer = 0;
    last = Date.now();
    void engine.run();
  };
  engine.events.on('status', (status) => useCloud.setState({ ...status, ...(status.state === 'idle' ? { available: true } : {}) }));
  engine.events.on('rescued', (name) => toast(`You no longer have access to a board. Your unsent changes were kept as “${name}”.`, { tone: 'danger' }));
  onSyncNeeded(() => {
    useCloud.setState({ pending: true });
    timer ||= window.setTimeout(run, DEBOUNCE);
  });
  window.addEventListener('online', run);
  document.addEventListener('visibilitychange', run);
  window.setInterval(() => {
    const due = Date.now() - last >= (openBoards > 0 ? OPEN_BOARD_INTERVAL : IDLE_INTERVAL);
    if (due && document.visibilityState === 'visible') run();
  }, 1000);
  run();
}

/** Uploads what is left. Returns false when something could not be uploaded. */
export async function syncBeforeLeaving(): Promise<boolean> {
  await sync?.run();
  return !(await sync?.store.pending());
}

/** Ends the session and removes this account's boards from the device. */
export async function signOut(): Promise<void> {
  // First the server: if it cannot be reached, stay signed in rather than leave a live session behind.
  await api.signOut();
  await forgetAccount();
}

export async function forgetAccount(): Promise<void> {
  await sync?.stop();
  for (const { id } of await repository.listBoards()) localStorage.removeItem(`inkflow:journal:${id}`);
  rememberAccount(null);
  await repository.destroy();
  location.assign('/');
}

const keepKey = `inkflow:keep-guest:${account?.id}`;
/** How many boards from before signing in could be added to the account. */
export async function countGuestBoards(): Promise<number> {
  if (!account || localStorage.getItem(keepKey)) return 0;
  return (await guestRepository().listBoards()).length;
}
export const keepGuestBoards = (): void => localStorage.setItem(keepKey, '1');

/** Each board is copied completely before the original is removed, so stopping halfway loses nothing. */
export async function moveGuestBoards(): Promise<void> {
  const guest = guestRepository();
  const folders = new Map<string, string>();
  for (const { id, name } of await guest.listFolders()) {
    folders.set(id, createId());
    await repository.putFolder({ id: folders.get(id)!, name });
  }
  for (const { id } of await guest.listBoards()) {
    const board = await guest.load(id);
    if (!board) continue;
    for (const el of board.elements) {
      const blob = el.type === 'image' && await guest.getAsset(el.assetId);
      if (blob) await repository.putAsset(blob);
    }
    // Ids from a single device, such as the first board's, are not unique across people.
    await repository.insert({ ...board.meta, id: createId(), folderId: folders.get(board.meta.folderId ?? '') ?? null }, board.elements);
    await guest.purgeBoards([id]);
  }
  for (const id of folders.keys()) await guest.deleteFolder(id);
}
