import type { InkElement } from '@/types/document';
import type { Scene } from '../scene';

export interface Command {
  readonly label: string;
  apply(): void;
  revert(): void;
  /** Returns a combined command if `next` continues this one, otherwise null. */
  merge(next: Command): Command | null;
}

export interface Edit {
  readonly before: InkElement | null;
  readonly after: InkElement | null;
}

export interface EditTarget {
  readonly scene: Scene;
  setSelection(ids: Iterable<string>): void;
}

/** Swaps element versions in and out; covers adding, updating and removing. */
export class EditCommand implements Command {
  constructor(
    private readonly target: EditTarget,
    readonly label: string,
    private readonly edits: ReadonlyMap<string, Edit>,
    private readonly selectionBefore: readonly string[],
    private readonly selectionAfter: readonly string[],
    private readonly mergeKey: string | null = null,
  ) {}

  apply(): void {
    this.target.scene.apply(Array.from(this.edits, ([id, e]) => [id, e.after] as const));
    this.target.setSelection(this.selectionAfter);
  }

  revert(): void {
    this.target.scene.apply(Array.from(this.edits, ([id, e]) => [id, e.before] as const));
    this.target.setSelection(this.selectionBefore);
  }

  merge(next: Command): Command | null {
    if (!(next instanceof EditCommand) || this.mergeKey === null || next.mergeKey !== this.mergeKey) return null;
    if (next.edits.size !== this.edits.size) return null;
    const edits = new Map<string, Edit>();
    for (const [id, edit] of this.edits) {
      const later = next.edits.get(id);
      if (!later) return null;
      edits.set(id, { before: edit.before, after: later.after });
    }
    return new EditCommand(this.target, this.label, edits, this.selectionBefore, next.selectionAfter, this.mergeKey);
  }
}
