import { openDB } from 'idb';
import { beforeEach, describe, expect, it } from 'vitest';
import { newElement } from '@/engine/commands/new-element';
import { parseBoard, serializeBoard } from '@/engine/serialization/schema';
import { sortBoards } from '@/features/dashboard/board-collection';
import { TEMPLATES } from '@/features/templates/catalog';
import { readBoardFile, writeBoardJson } from '@/services/board-file';
import { IdbRepository } from '@/services/idb-repository';
import type { ImageElement } from '@/types/document';
import { formatRelative } from '@/utils/relative-time';
import { rect } from './factories';

let n = 0;
let repo: IdbRepository;
beforeEach(() => { repo = new IdbRepository(`workspace-${++n}`); });

const image = (assetId: string): ImageElement => ({ ...newElement(1), type: 'image', assetId, name: 'pic', flipX: false, flipY: false, x: 0, y: 0, w: 10, h: 10 });

it('upgrades a Phase 1 database without losing anything', async () => {
  const name = `legacy-${n}`;
  const old = await openDB(name, 1, {
    upgrade(db) {
      db.createObjectStore('boards', { keyPath: 'id' });
      db.createObjectStore('elements', { keyPath: ['boardId', 'id'] }).createIndex('board', 'boardId');
    },
  });
  const { locked: _l, hidden: _h, flipY: _f, ...legacy } = rect(1, 2, 3, 4, { text: 'keep me' });
  await old.put('boards', { id: 'default', name: 'Lecture notes', schemaVersion: 1, createdAt: 5, updatedAt: 9, background: 'ruled', camera: { x: 1, y: 2, zoom: 3 } });
  await old.put('elements', { boardId: 'default', id: legacy.id, element: legacy });
  old.close();

  const upgraded = new IdbRepository(name);
  expect(await upgraded.listBoards()).toEqual([{
    id: 'default', name: 'Lecture notes', schemaVersion: 1, createdAt: 5, updatedAt: 9, background: 'ruled', camera: { x: 1, y: 2, zoom: 3 },
    lastOpenedAt: 9, favorite: false, folderId: null, deletedAt: null, role: 'owner', ownerName: null,
  }]);
  expect((await upgraded.load('default'))?.elements).toEqual([{ ...legacy, locked: false, hidden: false, flipY: false }]);
});

it('upgrades a Phase 2 database, keeping folders, pictures and favorites', async () => {
  const name = `phase2-${n}`;
  const old = await openDB(name, 2, {
    upgrade(db) {
      db.createObjectStore('boards', { keyPath: 'id' });
      db.createObjectStore('elements', { keyPath: ['boardId', 'id'] }).createIndex('board', 'boardId');
      db.createObjectStore('folders', { keyPath: 'id' });
      db.createObjectStore('assets', { keyPath: 'id' });
      db.createObjectStore('thumbnails', { keyPath: 'boardId' });
    },
  });
  const el = rect(1, 2, 3, 4);
  const board = { id: 'b', name: 'B', schemaVersion: 2, createdAt: 1, updatedAt: 2, background: 'grid', camera: null, lastOpenedAt: 3, favorite: true, folderId: 'f', deletedAt: null };
  await old.put('boards', board);
  await old.put('elements', { boardId: 'b', id: el.id, element: el });
  await old.put('folders', { id: 'f', name: 'Work' });
  await old.put('assets', { id: 'pic', blob: new Blob(['x']) });
  old.close();
  const upgraded = new IdbRepository(name);
  expect(await upgraded.listBoards()).toEqual([{ ...board, role: 'owner', ownerName: null }]);
  expect((await upgraded.load('b'))?.elements).toEqual([el]);
  expect(await upgraded.listFolders()).toEqual([{ id: 'f', name: 'Work' }]);
  expect((await upgraded.getAsset('pic'))?.size).toBe(1);
});

describe('boards', () => {
  it('saving from the editor keeps changes made in the dashboard', async () => {
    const { id } = await repo.createBoard({ name: 'A' });
    await repo.updateBoard(id, { favorite: true, folderId: 'f' });
    await repo.save({ boardId: id, meta: { name: 'B', schemaVersion: 2, updatedAt: 1, background: 'dots', camera: null }, upserts: [], deletes: [] });
    expect((await repo.listBoards())[0]).toMatchObject({ name: 'B', favorite: true, folderId: 'f' });
  });

  it('refuses to resurrect a deleted board', async () => {
    const { id } = await repo.createBoard({ name: 'A' });
    await repo.purgeBoards([id]);
    await expect(repo.save({ boardId: id, meta: { name: 'B', schemaVersion: 2, updatedAt: 1, background: 'dots', camera: null }, upserts: [rect(0, 0, 1, 1)], deletes: [] })).rejects.toThrow(/deleted/);
    expect(await repo.load(id)).toBeNull();
  });

  it('duplicates are independent', async () => {
    const el = rect(0, 0, 1, 1);
    const a = await repo.createBoard({ name: 'A', elements: [el] });
    const b = await repo.duplicateBoard(a.id);
    await repo.purgeBoards([a.id]);
    expect((await repo.load(b.id))?.elements).toEqual([el]);
    expect(b.name).toBe('A copy');
  });

  it('purging removes only pictures no other board uses', async () => {
    const shared = await repo.putAsset(new Blob(['shared']));
    const own = await repo.putAsset(new Blob(['own']));
    const a = await repo.createBoard({ name: 'A', elements: [image(shared), image(own)] });
    await repo.createBoard({ name: 'B', elements: [image(shared)] });
    await repo.purgeBoards([a.id]);
    expect(await repo.getAsset(own)).toBeNull();
    expect(await repo.getAsset(shared)).not.toBeNull();
  });

  it('deleting a folder keeps its boards', async () => {
    await repo.putFolder({ id: 'f', name: 'Work' });
    await repo.createBoard({ name: 'A', folderId: 'f' });
    await repo.deleteFolder('f');
    expect(await repo.listFolders()).toEqual([]);
    expect((await repo.listBoards())[0].folderId).toBeNull();
  });

  it('sorts and searches', async () => {
    for (const name of ['Plan 10', 'Plan 2', 'Notes']) await repo.createBoard({ name });
    const boards = await repo.listBoards();
    expect(sortBoards(boards, 'name').map((b) => b.name)).toEqual(['Notes', 'Plan 2', 'Plan 10']);
    expect(sortBoards(boards, 'name', '10 pla').map((b) => b.name)).toEqual(['Plan 10']);
  });
});

it('board files from version 1 still open', () => {
  const { locked: _l, hidden: _h, flipY: _f, ...legacy } = rect(1, 2, 3, 4);
  const board = parseBoard(JSON.stringify({ format: 'inkflow', schemaVersion: 1, name: 'Old', background: 'dots', elements: [legacy] }));
  expect(board.elements).toEqual([{ ...legacy, locked: false, hidden: false, flipY: false }]);
});

it('files carry their pictures and cannot overwrite existing ones', async () => {
  const id = await repo.putAsset(new Blob(['original'], { type: 'image/png' }));
  const json = await (await writeBoardJson(repo, { name: 'X', background: 'dots', elements: [image(id)] })).text();
  // Same id, different bytes.
  const forged = json.replace(btoa('original'), btoa('replaced'));
  const read = await readBoardFile(repo, new Blob([forged]));
  const el = read.elements[0];
  expect(el.type === 'image' && el.assetId !== id).toBe(true);
  expect((await repo.getAsset(id))?.size).toBe(8);
  expect(() => parseBoard(json.replace('data:image/png', 'data:text/html'))).toThrow(/damaged/);
});

it.each(TEMPLATES.map((t) => [t.id, t] as const))('template %s builds valid, editable elements', (id, t) => {
  const elements = t.build();
  expect(elements.length > 0).toBe(id !== 'blank');
  expect(parseBoard(serializeBoard({ name: t.name, background: t.background, elements })).elements).toEqual(elements);
  expect(new Set(elements.map((el) => el.id)).size).toBe(elements.length);
});

it('describes times', () => {
  const now = Date.UTC(2026, 5, 15);
  expect([10, 90, 7200, 86_400, 86_400 * 15].map((s) => formatRelative(now - s * 1000, now))).toEqual(['just now', '1 minute ago', '2 hours ago', 'yesterday', '2 weeks ago']);
});
