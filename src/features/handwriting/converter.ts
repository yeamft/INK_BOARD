import type { Engine } from '@/engine/engine';
import { elementBounds } from '@/engine/geometry/element-geometry';
import type { StrokeElement, TextElement } from '@/types/document';
import { isNear, noteGap, splitNotes, textFromInk } from './ink-to-text';
import type { Block } from './structure';

/** How long the pen rests before ink turns into text. Shorter than this interrupts words. */
export const PAUSE = 400;
/** Reading starts earlier, so the text is usually ready when the pause ends. */
export const READ_AFTER = 100;
const REMEMBERED = 8;

export interface ConverterOptions {
  enabled(): boolean;
  /** `null` leaves the ink alone. Called often with mostly the same strokes, so it should remember lines. */
  recognize(strokes: readonly StrokeElement[]): Promise<readonly Block[] | null>;
  failed(error: unknown): void;
}

/** Ink that was read before: replaced by `texts`, or kept as ink if there are none. */
interface Note { readonly strokes: readonly StrokeElement[]; readonly texts: readonly TextElement[] }

const touches = (a: readonly StrokeElement[], b: readonly StrokeElement[]): boolean => {
  const gap = noteGap([...a, ...b]);
  return a.some((s) => b.some((t) => isNear(elementBounds(s), elementBounds(t), gap)));
};

/**
 * Replaces freshly written ink with text as soon as the pen rests. Writing that
 * goes on next to it is read together with the earlier ink, so words and lists
 * stay whole. Only strokes drawn here with the pen count: never older ink,
 * pasted ink or other people's.
 */
export class HandwritingConverter {
  private fresh: StrokeElement[] = [];
  /** Most recent last. */
  private notes: Note[] = [];
  private lastStroke = 0;
  private timer = 0;
  private reading = false;
  private disposed = false;
  private wake: (() => void) | null = null;
  private readonly cleanups: (() => void)[];

  constructor(private readonly engine: Engine, private readonly options: ConverterOptions) {
    this.cleanups = [
      engine.events.on('drawn', (stroke) => {
        if (!options.enabled()) return;
        this.fresh.push(stroke);
        this.lastStroke = Date.now();
        this.schedule();
      }),
      engine.events.on('state', () => this.wake?.()),
    ];
  }

  dispose(): void {
    this.disposed = true;
    window.clearTimeout(this.timer);
    this.wake?.();
    for (const cleanup of this.cleanups) cleanup();
  }

  private schedule(): void {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.work(), READ_AFTER);
  }

  /** One round at a time; strokes that arrive meanwhile start the next one. */
  private async work(): Promise<void> {
    if (this.reading) return;
    this.reading = true;
    const strokes = this.fresh;
    const since = this.lastStroke;
    const isStale = (): boolean => this.fresh.length !== strokes.length || this.lastStroke !== since;
    this.fresh = [...strokes];
    try {
      const inks = splitNotes(strokes.filter((s) => this.isInk(s)));
      const results: { ink: StrokeElement[]; earlier: Note[]; blocks: readonly Block[] | null }[] = [];
      for (const ink of inks) {
        results.push(await this.read(ink));
        if (isStale()) return;
      }
      await this.rested(isStale);
      if (this.disposed || isStale()) return;
      this.fresh = [];
      if (this.options.enabled() && !this.engine.readOnly) for (const result of results) this.replace(result);
    } catch (error) {
      if (!isStale()) this.fresh = [];
      if (!this.disposed) this.options.failed(error);
    } finally {
      this.reading = false;
      if (!this.disposed && this.fresh.length > 0) this.schedule();
    }
  }

  /** Tries the ink with everything around it, then without what turned out not to be writing. */
  private async read(ink: StrokeElement[]): Promise<{ ink: StrokeElement[]; earlier: Note[]; blocks: readonly Block[] | null }> {
    this.notes = this.notes.filter((n) => this.isCurrent(n));
    const near = this.notes.filter((n) => touches(n.strokes, ink));
    const written = near.filter((n) => n.texts.length > 0);
    for (const earlier of written.length < near.length ? [near, written] : [near]) {
      const blocks = await this.options.recognize([...earlier.flatMap((n) => n.strokes), ...ink]);
      if (blocks) return { ink, earlier, blocks };
    }
    return { ink, earlier: [], blocks: null };
  }

  private replace({ ink, earlier, blocks }: { ink: StrokeElement[]; earlier: Note[]; blocks: readonly Block[] | null }): void {
    // Erased, moved or undone while it was read.
    if (!ink.every((s) => this.isInk(s)) || !earlier.every((n) => this.isCurrent(n))) return;
    const { engine } = this;
    const strokes = [...earlier.flatMap((n) => n.strokes), ...ink];
    const texts = blocks ? textFromInk(strokes, blocks, engine.styles.text.font, engine.nextZ()) : [];
    if (texts.length > 0) {
      const old = [...strokes, ...earlier.flatMap((n) => n.texts)];
      engine.run('Convert handwriting', () => {
        engine.scene.apply(old.filter((el) => engine.scene.has(el.id)).map((el) => [el.id, null] as const));
        engine.add(texts);
      });
    }
    this.notes = [...this.notes.filter((n) => texts.length === 0 || !earlier.includes(n)), { strokes: texts.length > 0 ? strokes : ink, texts }].slice(-REMEMBERED);
  }

  /** The very stroke that was drawn: not erased, moved, restyled or undone since. */
  private isInk(s: StrokeElement): boolean {
    return this.engine.scene.get(s.id) === s;
  }

  /** Whether a note is still as this class left it. Text that was edited or undone belongs to the person. */
  private isCurrent({ strokes, texts }: Note): boolean {
    return texts.length > 0 ? texts.every((t) => this.engine.scene.get(t.id) === t) : strokes.every((s) => this.isInk(s));
  }

  /** Waits for the end of the pause, and never changes the board under a moving pen or an open text box. */
  private async rested(isStale: () => boolean): Promise<void> {
    const { engine } = this;
    while (!this.disposed && !isStale()) {
      const left = this.lastStroke + PAUSE - Date.now();
      if (left > 0) await new Promise((resolve) => window.setTimeout(resolve, left));
      else if (engine.interacting || engine.editingId !== null) await new Promise<void>((resolve) => { this.wake = resolve; });
      else return;
    }
    this.wake = null;
  }
}
