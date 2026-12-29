import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';

interface NamePromptProps { title: string; description: string; initial?: string; submit: string; onSubmit(name: string): void; onClose(): void }

export function NamePrompt({ title, description, initial = '', submit, onSubmit, onClose }: NamePromptProps) {
  const [name, setName] = useState(initial);
  return (
    <Dialog open onClose={onClose} title={title} description={description} className="max-w-sm">
      <form className="px-5 pb-5" onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        onSubmit(name);
        onClose();
      }}>
        <input autoFocus aria-label="Name" value={name} maxLength={120} onFocus={(e) => e.target.select()} onChange={(e) => setName(e.target.value)}
          className="mb-4 h-10 w-full rounded-lg border border-line bg-transparent px-3 text-sm outline-none focus:border-primary" />
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="md" onClick={onClose}>Cancel</Button>
          <Button variant="primary" size="md" type="submit" disabled={!name.trim()}>{submit}</Button>
        </div>
      </form>
    </Dialog>
  );
}

interface ConfirmProps { title: string; description: string; confirm: string; onConfirm(): void; onClose(): void }

export function Confirm({ title, description, confirm, onConfirm, onClose }: ConfirmProps) {
  return (
    <Dialog open onClose={onClose} title={title} description={description} className="max-w-sm">
      <div className="flex justify-end gap-2 px-5 pb-5">
        <Button variant="outline" size="md" onClick={onClose}>Cancel</Button>
        <Button variant="danger" size="md" onClick={() => {
          onConfirm();
          onClose();
        }}>{confirm}</Button>
      </div>
    </Dialog>
  );
}
