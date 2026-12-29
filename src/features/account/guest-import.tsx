import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { countGuestBoards, keepGuestBoards, moveGuestBoards } from '@/services/cloud/runtime';
import { toast } from '@/stores/toast-store';

/** Offers to bring along boards made before signing in. Never automatic: the computer may be shared. */
export function GuestImport() {
  const client = useQueryClient();
  const { data: count = 0, refetch } = useQuery({ queryKey: ['guest-boards'], queryFn: countGuestBoards });
  const move = useMutation({
    mutationFn: moveGuestBoards,
    onSuccess: () => toast('Your boards are now in your account.'),
    onError: () => toast('Not every board could be moved. The rest are still on this device.', { tone: 'danger' }),
    onSettled: () => Promise.all([refetch(), client.invalidateQueries({ queryKey: ['boards'] }), client.invalidateQueries({ queryKey: ['folders'] })]),
  });
  if (count === 0) return null;
  return (
    <section aria-label="Boards on this device" className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line px-4 py-3">
      <div>
        <h2 className="font-semibold">{count === 1 ? 'One board was' : `${count} boards were`} made on this device before you signed in</h2>
        <p className="text-muted">Move {count === 1 ? 'it' : 'them'} to your account to use {count === 1 ? 'it' : 'them'} here and on your other devices.</p>
      </div>
      <div className="flex gap-2">
        <Button variant="outline" size="md" disabled={move.isPending} onClick={() => {
          keepGuestBoards();
          void refetch();
        }}>Leave on device</Button>
        <Button variant="primary" size="md" disabled={move.isPending} onClick={() => move.mutate()}>{move.isPending ? 'Moving…' : 'Move to account'}</Button>
      </div>
    </section>
  );
}
