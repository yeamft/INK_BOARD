import type { Engine } from '@/engine/engine';
import { elementBounds } from '@/engine/geometry/element-geometry';
import type { StrokeElement } from '@/types/document';
import { isNear, noteGap, splitNotes, textFromInk } from './ink-to-text';
import type { Block } from './structure';

/** How long the pen rests before what it wrote is converted. */
export const PAUSE = 1500;

export interface ConverterOptions {
  enabled(): boolean;
  /** `null` leaves the ink alone. */
  recognize(strokes: readonly StrokeElement[]): Promise<readonly Block[] | null>;
  failed(error: unknown): void;
}

/**
 * Replaces freshly written ink with text once the pen rests. Only strokes drawn
 * here with the pen count: never older ink, pasted ink or other people's.
 */
export class HandwritingConverter {
  private fresh: StrokeElement[] = [];
  private timer = 0;
  private disposed = false;
  private readonly cleanups: (() => void)[];

  constructor(private readonly engine: Engine, private readonly options: ConverterOptions) {
    this.cleanups = [
      engine.events.on('drawn', (stroke) => {
        if (!options.enabled()) return;
        this.fresh.push(stroke);
        this.wait();
      }),
    ];
  }

  dispose(): void {
    this.disposed = true;
    window.clearTimeout(this.timer);
    for (const cleanup of this.cleanups) cleanup();
  }

  private wait(): void {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.convert(), PAUSE);
  }

  /** Strokes that were not erased, moved, restyled or undone since. */
  private untouched(strokes: readonly StrokeElement[]): StrokeElement[] {
    return strokes.filter((s) => this.engine.scene.get(s.id) === s);
  }

  private convert(): void {
    if (!this.options.enabled()) {
      this.fresh = [];
      return;
    }
    if (this.engine.interacting) return this.wait();
    const notes = splitNotes(this.untouched(this.fresh));
    this.fresh = [];
    for (const note of notes) void this.convertNote(note);
  }

  private async convertNote(note: StrokeElement[]): Promise<void> {
    try {
      const blocks = await this.options.recognize(note);
      await this.idle();
      if (this.disposed || !this.options.enabled() || this.engine.readOnly) return;
      if (this.untouched(note).length < note.length) return;
      // Writing went on in the same place: read all of it again after the next pause.
      const gap = noteGap(note);
      if (this.fresh.some((f) => note.some((s) => isNear(elementBounds(s), elementBounds(f), gap)))) {
        this.fresh = [...note, ...this.fresh];
        return this.wait();
      }
      const texts = blocks ? textFromInk(note, blocks, this.engine.styles.text.font, this.engine.nextZ()) : [];
      if (texts.length === 0) return;
      this.engine.run('Convert handwriting', () => {
        this.engine.scene.apply(note.map((s) => [s.id, null] as const));
        this.engine.add(texts);
      });
    } catch (error) {
      if (!this.disposed) this.options.failed(error);
    }
  }

  /** Never changes the board under a moving pen or an open text box. */
  private idle(): Promise<void> {
    const { engine } = this;
    const ready = (): boolean => this.disposed || (!engine.interacting && engine.editingId === null);
    if (ready()) return Promise.resolve();
    return new Promise((resolve) => {
      const done = (): void => {
        off();
        resolve();
      };
      const off = engine.events.on('state', () => ready() && done());
      this.cleanups.push(done);
    });
  }
}
