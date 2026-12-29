import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Autosave, recover, type SaveStatus } from '@/services/autosave';
import { IdbRepository } from '@/services/idb-repository';
import type { EditorMeta } from '@/services/board-repository';
import type { InkElement } from '@/types/document';
import { rect } from './factories';

let repo: IdbRepository;
let boardId: string;
let live: Map<string, InkElement>;
let statuses: SaveStatus[];
let autosave: Autosave;
let clock = Date.now() + 1e6;
let db = 0;
const meta = (): EditorMeta => ({ name: 'Board', schemaVersion: 2, updatedAt: ++clock, background: 'dots', camera: null });

beforeEach(async () => {
  localStorage.clear();
  repo = new IdbRepository(`test-${++db}`);
  boardId = (await repo.createBoard({ name: 'Board' })).id;
  live = new Map();
  statuses = [];
  autosave = new Autosave(repo, { boardId, element: (id) => live.get(id), meta }, (s) => statuses.push(s));
});

const put = (el: InkElement) => { live.set(el.id, el); autosave.touch([el.id]); };

describe('autosave', () => {
  it('stores upserts and deletes incrementally', async () => {
    const [a, b] = [rect(0, 0, 1, 1), rect(5, 5, 1, 1)];
    put(a);
    put(b);
    await autosave.flush();
    live.delete(a.id);
    autosave.touch([a.id]);
    await autosave.flush();
    expect((await repo.load(boardId))?.elements).toEqual([b]);
    expect(statuses.at(-1)).toBe('saved');
  });

  it('reports failure and keeps the changes for a retry', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const save = vi.spyOn(repo, 'save').mockRejectedValueOnce(new Error('disk full'));
    put(rect(0, 0, 1, 1));
    await autosave.flush();
    expect(statuses.at(-1)).toBe('error');
    save.mockRestore();
    await autosave.flush();
    expect(statuses.at(-1)).toBe('saved');
    expect((await repo.load(boardId))?.elements).toHaveLength(1);
  });

  it('recovers edits, including in-flight ones, when the page dies before IndexedDB finishes', async () => {
    vi.spyOn(repo, 'save').mockImplementation(() => new Promise(() => {}));
    const [a, b] = [rect(0, 0, 1, 1), rect(5, 5, 1, 1)];
    put(a);
    void autosave.flush(); // never completes
    await Promise.resolve();
    put(b);
    autosave.journal();
    vi.mocked(repo.save).mockRestore();
    const board = await recover(repo, boardId);
    expect(board?.elements.map((el) => el.id).sort()).toEqual([a.id, b.id].sort());
    expect(localStorage.length).toBe(0);
  });

  it('ignores a journal older than the stored board', async () => {
    const el = rect(0, 0, 1, 1);
    localStorage.setItem(`inkflow:journal:${boardId}`, JSON.stringify({ boardId, meta: { ...meta(), updatedAt: 1 }, upserts: [], deletes: [el.id] }));
    await repo.save({ boardId, meta: meta(), upserts: [el], deletes: [] });
    expect((await recover(repo, boardId))?.elements).toHaveLength(1);
  });

  it('camera moves save quietly', async () => {
    autosave.touchMeta(true);
    expect(statuses).toEqual([]);
    await autosave.flush();
    expect(statuses).toEqual(['saved']);
  });
});
