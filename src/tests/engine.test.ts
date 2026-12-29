import { beforeEach, describe, expect, it } from 'vitest';
import { Engine } from '@/engine/engine';
import { BoardFileError, parseBoard, parseElements, serializeBoard, serializeElements } from '@/engine/serialization/schema';
import { layoutText } from '@/engine/text/layout';
import type { InkElement } from '@/types/document';
import { ids, line, rect, stroke, text } from './factories';

let engine: Engine;
let a: InkElement, b: InkElement, c: InkElement;
const state = () => JSON.stringify(engine.scene.all());

beforeEach(() => {
  engine = new Engine();
  [a, b, c] = [rect(0, 0, 100, 100), rect(50, 50, 100, 100), rect(60, 60, 20, 20)];
  engine.load([a, b, c], null);
  engine.setTool('select');
});

describe('history', () => {
  it('undoes and redoes a mixed sequence back to identical states', () => {
    const states = [state()];
    const steps: (() => void)[] = [
      () => { engine.setSelection([a.id, b.id]); engine.updateSelection('Opacity', (el) => ({ ...el, opacity: 0.5 })); },
      () => engine.groupSelection(),
      () => engine.duplicateSelection(),
      () => engine.reorderSelection('back'),
      () => engine.deleteSelection(),
      () => engine.replaceAll([stroke([[0, 0], [9, 9]])], 'Open'),
    ];
    for (const step of steps) {
      step();
      states.push(state());
    }
    for (let i = steps.length - 1; i >= 0; i--) {
      engine.undo();
      expect(state()).toBe(states[i]);
    }
    expect(engine.history.canUndo).toBe(false);
    for (let i = 1; i <= steps.length; i++) {
      engine.redo();
      expect(state()).toBe(states[i]);
    }
    expect(engine.history.canRedo).toBe(false);
  });

  it('merges rapid nudges but not different actions', () => {
    engine.setSelection([a.id]);
    for (let i = 0; i < 5; i++) engine.nudge(1, 0);
    engine.updateSelection('Opacity', (el) => ({ ...el, opacity: 0.3 }), 'opacity');
    engine.undo();
    expect(engine.scene.get(a.id)).toMatchObject({ x: 5, opacity: 1 });
    engine.undo();
    expect(engine.scene.get(a.id)?.x).toBe(0);
  });

  it('records nothing for no-ops and drops redo after a new edit', () => {
    engine.run('Nothing', () => {});
    expect(engine.history.canUndo).toBe(false);
    engine.setSelection([a.id]);
    engine.nudge(1, 0);
    engine.undo();
    engine.setSelection([b.id]);
    engine.deleteSelection();
    expect(engine.history.canRedo).toBe(false);
  });

  it('restores the selection', () => {
    engine.setSelection([a.id, c.id]);
    engine.deleteSelection();
    expect(engine.selection.size).toBe(0);
    engine.undo();
    expect([...engine.selection].sort()).toEqual([a.id, c.id].sort());
  });
});

describe('text editing', () => {
  it('is one undo step, and abandoning empty text leaves no trace', () => {
    const t = text('one');
    engine.load([t], null);
    engine.startEditing(t.id);
    for (const value of ['one t', 'one tw', 'one two']) engine.setText(value);
    engine.stopEditing();
    engine.undo();
    expect(engine.scene.get(t.id)).toBe(t);

    engine.begin('Add text');
    const empty = text('');
    engine.add([empty]);
    engine.startEditing(empty.id);
    engine.stopEditing();
    expect(engine.scene.has(empty.id)).toBe(false);
    expect(engine.history.canRedo).toBe(true);
  });

  it('grows a shape to hold its label', () => {
    engine.startEditing(a.id);
    engine.setText('word '.repeat(60).trim());
    expect(engine.scene.get(a.id)!.h).toBeGreaterThan(100);
    expect(engine.scene.get(a.id)!.y).toBe(0);
  });
});

describe('arranging', () => {
  it('reorders relative to overlapping neighbours', () => {
    engine.setSelection([a.id]);
    engine.reorderSelection('forward');
    expect(ids(engine.scene.all())).toEqual([b.id, a.id, c.id]);
    engine.reorderSelection('front');
    expect(ids(engine.scene.all())).toEqual([b.id, c.id, a.id]);
    engine.reorderSelection('back');
    expect(ids(engine.scene.all())).toEqual([a.id, b.id, c.id]);
  });

  it('survives thousands of insertions into the same gap', () => {
    engine.setSelection([c.id]);
    for (let i = 0; i < 200; i++) {
      engine.setSelection([i % 2 ? c.id : a.id]);
      engine.reorderSelection('backward');
      engine.reorderSelection('forward');
    }
    expect(new Set(engine.scene.all().map((el) => el.z)).size).toBe(3);
  });

  it('selects whole groups and gives copies their own group', () => {
    engine.setSelection([a.id, b.id]);
    engine.groupSelection();
    engine.selectWithGroups([a.id]);
    expect(engine.selection.size).toBe(2);
    engine.duplicateSelection();
    const copy = engine.selected()[0];
    expect(copy.groups[0]).not.toBe(engine.scene.get(a.id)!.groups[0]);
    engine.ungroupSelection();
    expect(engine.selected().every((el) => el.groups.length === 0)).toBe(true);
  });
});

describe('board files', () => {
  const board = () => ({ name: 'Plan', background: 'grid' as const, assets: {}, elements: [a, line(0, 0, 9, 9, 3), stroke([[1, 2], [3, 4]]), text('ሰላም 👋')] });

  it('round-trips every element type', () => {
    const file = board();
    expect(parseBoard(serializeBoard(file))).toEqual(file);
  });

  it('explains what is wrong with a bad file', () => {
    const edit = (patch: object) => JSON.stringify({ ...JSON.parse(serializeBoard(board())), ...patch });
    expect(() => parseBoard('nope')).toThrow(/not valid JSON/);
    expect(() => parseBoard('{"a":1}')).toThrow(/not an InkFlow board/);
    expect(() => parseBoard(edit({ schemaVersion: 99 }))).toThrow(/newer version/);
    expect(() => parseBoard(edit({ elements: [{ ...a, x: null }] }))).toThrow(BoardFileError);
    expect(() => parseBoard(edit({ elements: [{ ...a, fill: 'url(javascript:1)' }] }))).toThrow(/damaged/);
  });

  it('recognises its own clipboard payload only', () => {
    expect(parseElements(serializeElements([a]))).toEqual([a]);
    expect(parseElements('just some text')).toBeNull();
  });
});

it('wraps text at spaces, long words and CJK characters', () => {
  const spec = { font: 'sans', fontSize: 20 } as const; // 10 px per character in tests
  const lines = (s: string, w: number) => layoutText(s, spec, w).lines.map((l) => l.text);
  expect(lines('hello big world', 100)).toEqual(['hello big ', 'world']);
  expect(lines('abcdefghij', 40)).toEqual(['abcd', 'efgh', 'ij']);
  expect(lines('漢字漢字', 20)).toEqual(['漢字', '漢字']);
  expect(lines('a\n\nb', 100)).toEqual(['a', '', 'b']);
});

describe('work of other people', () => {
  it('appears without becoming part of this person’s history', () => {
    engine.setSelection([a.id]);
    engine.updateSelection('Opacity', (el) => ({ ...el, opacity: 0.5 }));
    const theirs = rect(500, 0, 10, 10);
    engine.applyRemote([[theirs.id, theirs], [b.id, null]]);
    expect(ids(engine.scene.all())).toEqual([a.id, c.id, theirs.id]);
    engine.undo();
    expect(engine.scene.get(a.id)?.opacity).toBe(1);
    expect(engine.scene.get(theirs.id)).toBe(theirs);
    expect(engine.scene.get(b.id)).toBeUndefined();
    expect(engine.history.canUndo).toBe(false);
  });

  it('drops an element deleted elsewhere from the selection', () => {
    engine.setSelection([a.id, b.id]);
    engine.applyRemote([[b.id, null]]);
    expect(ids(engine.selected())).toEqual([a.id]);
    engine.deleteSelection();
    expect(ids(engine.scene.all())).toEqual([c.id]);
  });
});

it('a view-only board cannot be changed by any command', () => {
  engine.setSelection([a.id, b.id]);
  engine.updateSelection('Opacity', (el) => ({ ...el, opacity: 0.5 }));
  engine.readOnly = true;
  const before = state();
  engine.setSelection([a.id, b.id]);
  engine.updateSelection('Opacity', (el) => ({ ...el, opacity: 0.1 }));
  engine.groupSelection();
  engine.duplicateSelection();
  engine.reorderSelection('back');
  engine.deleteSelection();
  engine.replaceAll([], 'Open');
  engine.undo();
  engine.redo();
  engine.setTool('pen');
  expect(engine.tool).toBe('hand');
  expect(state()).toBe(before);
});
