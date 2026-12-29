import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Engine } from '@/engine/engine';
import { HandwritingConverter, PAUSE, READ_AFTER } from '@/features/handwriting/converter';
import { splitNotes, textFromInk } from '@/features/handwriting/ink-to-text';
import { readNote, splitLines, type Block } from '@/features/handwriting/structure';
import type { StrokeElement, TextElement } from '@/types/document';
import { stroke } from './factories';

const word = (x: number, y: number, extra: Partial<StrokeElement> = {}) => stroke([[x, y], [x + 100, y + 40]], extra);
const hello: Block[] = [{ kind: 'paragraph', text: 'hello' }];

describe('text from ink', () => {
  it('keeps neighbouring words together and distant notes apart', () => {
    const [a, b, far] = [word(0, 0), word(130, 0), word(2000, 0)];
    expect(splitNotes([a, far, b]).map((n) => n.length).sort()).toEqual([1, 2]);
  });

  it('turns blocks into headings and lists inside the area of the ink', () => {
    const ink = [stroke([[100, 50], [500, 350]], { color: '#112233' })];
    const [title, list, ...rest] = textFromInk(ink, [
      { kind: 'heading', text: 'Plan' }, { kind: 'bullet', text: 'paper' }, { kind: 'numbered', text: '2. ink' }, { kind: 'todo', text: 'call' }, { kind: 'done', text: 'pay' },
    ], 'sans', 7);
    expect(rest).toEqual([]);
    expect(title).toMatchObject({ text: 'Plan', bold: true, textColor: '#112233', z: 7 });
    expect(list).toMatchObject({ text: '• paper\n2. ink\n☐ call\n☑ pay', bold: false });
    expect(title.fontSize).toBeGreaterThan(list.fontSize);
    expect(list.y).toBeCloseTo(title.y + title.h);
    expect(list.y + list.h).toBeLessThanOrEqual(353);
  });

  it('wraps long paragraphs at the width of the ink without splitting words', () => {
    const [el] = textFromInk([stroke([[0, 0], [300, 200]])], [{ kind: 'paragraph', text: 'several words that wrapped over some lines' }], 'sans', 1);
    expect(el.autoWidth).toBe(false);
    expect(el.w).toBeLessThan(310);
    const [narrow] = textFromInk([stroke([[0, 0], [40, 400]])], [{ kind: 'paragraph', text: 'narrow' }], 'sans', 1);
    expect(narrow.w).toBeLessThanOrEqual(45);
    expect(narrow.h).toBeLessThan(50);
  });
});

describe('structure', () => {
  const dash = (x: number, y: number, w = 20) => stroke([[x, y], [x + w, y + 1]]);
  const box = (x: number, y: number) => stroke([[x, y], [x + 30, y], [x + 30, y + 30], [x, y + 30], [x, y]]);
  /** Answers line by line, top to bottom. */
  const reads = (...texts: string[]) => async () => ({ text: texts.shift()!, confidence: 0.9 });

  it('finds lines, bullets, boxes, ticks and underlines', () => {
    const lines = splitLines([
      word(0, 0), dash(0, 48, 100),
      dash(0, 120), word(40, 100),
      box(0, 205), word(50, 200),
      box(0, 305), stroke([[5, 320], [12, 330], [28, 300]]), word(50, 300),
    ]);
    expect(lines.map((l) => [l.marker, l.underlined, l.strokes.length])).toEqual([[null, true, 1], ['bullet', false, 1], ['todo', false, 1], ['done', false, 1]]);
  });

  it('builds headings, lists and wrapped paragraphs', async () => {
    const list = [word(0, 0), dash(0, 120), word(40, 100), word(0, 200)];
    expect(await readNote(list, reads('Shopping .', 'milk', '2) bread'))).toEqual([
      { kind: 'heading', text: 'Shopping' }, { kind: 'bullet', text: 'milk' }, { kind: 'numbered', text: '2) bread' },
    ]);
    expect(await readNote([word(0, 0), word(0, 80), stroke([[0, 160], [40, 200]]), word(0, 240)], reads('one', 'two', 'three', 'four'))).toEqual([
      { kind: 'paragraph', text: 'one two three' }, { kind: 'paragraph', text: 'four' },
    ]);
  });

  it('leaves drawings alone', async () => {
    expect(await readNote([word(0, 0)], async () => ({ text: 'ITA', confidence: 0.3 }))).toBeNull();
    expect(await readNote([word(0, 0)], reads('0'))).toBeNull();
    expect(await readNote([word(0, 0)], reads('A'))).toBeNull();
    expect(await readNote([dash(0, 0)], reads('-'))).toBeNull();
  });
});

describe('converter', () => {
  let engine: Engine, enabled: boolean, converter: HandwritingConverter;
  const recognize = vi.fn<(strokes: readonly StrokeElement[]) => Promise<readonly Block[] | null>>();
  const failed = vi.fn();
  const draw = (el = word(0, 0)): StrokeElement => {
    engine.run('Draw', () => engine.add([el]));
    engine.events.emit('drawn', el);
    return el;
  };
  const texts = () => engine.scene.all().filter((el): el is TextElement => el.type === 'text').map((el) => el.text);
  const pause = () => vi.advanceTimersByTimeAsync(PAUSE);

  beforeEach(() => {
    vi.useFakeTimers();
    recognize.mockReset().mockResolvedValue(hello);
    failed.mockReset();
    enabled = true;
    engine = new Engine();
    converter = new HandwritingConverter(engine, { enabled: () => enabled, recognize, failed });
  });
  afterEach(() => {
    converter.dispose();
    vi.useRealTimers();
  });

  it('replaces ink after a pause; one undo brings it back for good', async () => {
    const ink = draw();
    await vi.advanceTimersByTimeAsync(PAUSE - 1);
    expect(texts()).toEqual([]);
    await pause();
    expect(texts()).toEqual(['hello']);
    expect(engine.scene.has(ink.id)).toBe(false);
    engine.undo();
    expect(engine.scene.all()).toEqual([ink]);
    await vi.advanceTimersByTimeAsync(PAUSE * 3);
    expect(recognize).toHaveBeenCalledTimes(1);
  });

  it('does nothing while turned off, and leaves drawings and failures as ink', async () => {
    enabled = false;
    draw();
    await pause();
    expect(recognize).not.toHaveBeenCalled();
    enabled = true;
    recognize.mockResolvedValueOnce(null);
    draw();
    await pause();
    recognize.mockRejectedValueOnce(new Error('offline'));
    draw();
    await pause();
    expect(failed).toHaveBeenCalledTimes(1);
    expect(engine.scene.size).toBe(3);
    expect(texts()).toEqual([]);
  });

  it('drops the answer when the ink was undone meanwhile', async () => {
    let answer = (_: Block[]): void => {};
    recognize.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    draw();
    await pause();
    engine.undo();
    answer(hello);
    await vi.advanceTimersByTimeAsync(0);
    expect(engine.scene.size).toBe(0);
  });

  it('waits for the moving pen', async () => {
    draw();
    await vi.advanceTimersByTimeAsync(READ_AFTER);
    engine.setBusy(true);
    await vi.advanceTimersByTimeAsync(PAUSE * 3);
    expect(texts()).toEqual([]);
    draw(word(120, 0));
    engine.setBusy(false);
    await vi.advanceTimersByTimeAsync(PAUSE * 2);
    expect(recognize.mock.lastCall?.[0]).toHaveLength(2);
    expect(texts()).toEqual(['hello']);
    expect(engine.scene.size).toBe(1);
  });

  it('reads on when writing continues next to its text, but not next to edited text', async () => {
    const a = draw();
    await pause();
    recognize.mockResolvedValue([{ kind: 'paragraph', text: 'hello world' }]);
    const b = draw(word(120, 0));
    await pause();
    expect(recognize.mock.lastCall?.[0]).toEqual([a, b]);
    expect(texts()).toEqual(['hello world']);
    engine.undo();
    expect(texts()).toEqual(['hello']);
    expect(engine.scene.get(b.id)).toBe(b);

    const [first] = engine.scene.all().filter((el) => el.type === 'text');
    engine.setSelection([first.id]);
    engine.nudge(1, 0);
    const c = draw(word(240, 0));
    await pause();
    expect(recognize.mock.lastCall?.[0]).toEqual([c]);
  });

  it('completes a word whose beginning could not be read, and reads a label beside a drawing', async () => {
    recognize.mockResolvedValue(null);
    const a = draw();
    await pause();
    recognize.mockResolvedValue(hello);
    const b = draw(word(120, 0));
    await pause();
    expect(recognize.mock.lastCall?.[0]).toEqual([a, b]);
    expect(texts()).toEqual(['hello']);

    recognize.mockResolvedValue(null);
    const drawing = draw(word(2000, 0));
    await pause();
    recognize.mockImplementation(async (s) => (s.includes(drawing) ? null : hello));
    draw(word(2120, 0));
    await pause();
    expect(texts()).toEqual(['hello', 'hello']);
    expect(engine.scene.has(drawing.id)).toBe(true);
  });
});
