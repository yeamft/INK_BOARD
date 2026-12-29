import type { Command } from '../commands/command';

const LIMIT = 500;
const MERGE_WINDOW = 800;

/** Undo/redo stacks. Knows nothing about elements; it only runs commands. */
export class History {
  private undoStack: Command[] = [];
  private redoStack: Command[] = [];
  private lastPush = 0;

  constructor(private readonly onChange: () => void, private readonly now: () => number = () => performance.now()) {}

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  /** Records a command that has already taken effect. */
  push(command: Command): void {
    const time = this.now();
    const merged = time - this.lastPush < MERGE_WINDOW && this.redoStack.length === 0 ? this.undoStack.at(-1)?.merge(command) : null;
    this.lastPush = time;
    if (merged) {
      this.undoStack[this.undoStack.length - 1] = merged;
    } else {
      this.undoStack.push(command);
      if (this.undoStack.length > LIMIT) this.undoStack.shift();
    }
    this.redoStack = [];
    this.onChange();
  }

  undo(): void {
    const command = this.undoStack.pop();
    if (!command) return;
    command.revert();
    this.redoStack.push(command);
    this.lastPush = 0;
    this.onChange();
  }

  redo(): void {
    const command = this.redoStack.pop();
    if (!command) return;
    command.apply();
    this.undoStack.push(command);
    this.lastPush = 0;
    this.onChange();
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
    this.onChange();
  }
}
