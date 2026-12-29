import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { newElement } from '../../src/engine/commands/new-element';
import { SyncEngine } from '../../src/services/cloud/sync-engine';
import { IdbRepository } from '../../src/services/idb-repository';
import { SCHEMA_VERSION, type ImageElement, type InkElement } from '../../src/types/document';
import { rect } from '../../src/tests/factories';
import { PASSWORD, startServer } from './harness';

const { browser, person } = await startServer();
type Browser = ReturnType<typeof browser>;
let devices = 0;

/** One browser profile: its own database and connection. */
function device(b: Browser) {
  const repo = new IdbRepository(`device-${++devices}`, { cloud: { changed: () => {}, download: (board, id) => b.api.getAsset(board, id) } });
  const engine = new SyncEngine(repo, b.api);
  const rescued: string[] = [];
  engine.events.on('rescued', (name) => rescued.push(name));
  const save = async (boardId: string, upserts: InkElement[], deletes: string[] = [], name?: string) => {
    const meta = (await repo.getBoard(boardId))!;
    await repo.save({ boardId, meta: { ...meta, name: name ?? meta.name, schemaVersion: SCHEMA_VERSION, updatedAt: Date.now() }, upserts, deletes });
  };
  const content = async (boardId: string) => ((await repo.load(boardId))?.elements ?? []).toSorted((p, q) => (p.id < q.id ? -1 : 1));
  const sync = async () => {
    await engine.run();
    return engine.status.state;
  };
  return { repo, engine, save, content, sync, rescued, net: b.state };
}
const sorted = (els: InkElement[]): InkElement[] => els.toSorted((p, q) => (p.id < q.id ? -1 : 1));

async function twoDevices() {
  const p = await person();
  const second = browser();
  await second.api.signIn({ email: p.user.email, password: PASSWORD });
  return { p, a: device(p), b: device(second) };
}

describe('one account, two devices', () => {
  it('boards, content, folders and favorites travel both ways', async () => {
    const { a, b } = await twoDevices();
    const els = [rect(0, 0, 10, 10), rect(50, 0, 10, 10)];
    await a.repo.putFolder({ id: 'f1', name: 'Work' });
    const { id } = await a.repo.createBoard({ name: 'Plan', folderId: 'f1', elements: els });
    await a.repo.updateBoard(id, { favorite: true });
    expect(await a.sync()).toBe('idle');
    expect(a.engine.status.pending).toBe(false);

    expect(await b.sync()).toBe('idle');
    expect(await b.repo.listFolders()).toEqual([{ id: 'f1', name: 'Work' }]);
    expect(await b.repo.getBoard(id)).toMatchObject({ name: 'Plan', folderId: 'f1', favorite: true, role: 'owner' });
    expect(await b.content(id)).toEqual(sorted(els));

    await b.save(id, [{ ...els[0], x: 7 }], [els[1].id], 'Better plan');
    await b.sync();
    await a.sync();
    expect(await a.content(id)).toEqual([{ ...els[0], x: 7 }]);
    expect((await a.repo.getBoard(id))?.name).toBe('Better plan');

    await a.repo.deleteFolder('f1');
    await a.repo.purgeBoards([id]);
    await a.sync();
    await b.sync();
    expect(await b.repo.listBoards()).toEqual([]);
    expect(await b.repo.listFolders()).toEqual([]);
  });

  it('merges offline work element by element; the last upload wins a conflict', async () => {
    const { a, b } = await twoDevices();
    const [shared, onlyA, onlyB] = [rect(0, 0, 1, 1), rect(1, 0, 1, 1), rect(2, 0, 1, 1)];
    const { id } = await a.repo.createBoard({ name: 'X', elements: [shared] });
    await a.sync();
    await b.sync();
    a.net.online = false;
    await a.save(id, [{ ...shared, x: 100 }, onlyA]);
    expect(await a.sync()).toBe('offline');
    expect(a.engine.status.pending).toBe(true);
    await b.save(id, [{ ...shared, x: 200 }, onlyB]);
    await b.sync();
    a.net.online = true;
    await a.sync();
    await b.sync();
    const expected = sorted([{ ...shared, x: 100 }, onlyA, onlyB]);
    expect(await a.content(id)).toEqual(expected);
    expect(await b.content(id)).toEqual(expected);
  });

  it('keeps edits made while an upload is under way', async () => {
    const { a, b } = await twoDevices();
    const el = rect(0, 0, 1, 1);
    const { id } = await a.repo.createBoard({ name: 'X', elements: [el] });
    await a.sync();
    await a.save(id, [{ ...el, x: 1 }], [], 'First');
    a.net.beforeAnswer = async (path) => {
      if (!path.endsWith('/changes')) return;
      a.net.beforeAnswer = null;
      await a.save(id, [{ ...el, x: 2 }], [], 'Second');
    };
    await a.sync();
    expect(await a.content(id)).toEqual([{ ...el, x: 2 }]);
    await a.sync();
    await b.sync();
    expect(await b.content(id)).toEqual([{ ...el, x: 2 }]);
    expect((await b.repo.getBoard(id))?.name).toBe('Second');
  });

  it('keeps an edit made while a newer version of the same element is downloading', async () => {
    const { a, b } = await twoDevices();
    const el = rect(0, 0, 1, 1);
    const { id } = await a.repo.createBoard({ name: 'X', elements: [el] });
    await a.sync();
    await b.sync();
    await b.save(id, [{ ...el, x: 50 }]);
    await b.sync();
    a.net.beforeAnswer = async (path) => {
      if (!path.includes('/changes')) return;
      a.net.beforeAnswer = null;
      await a.save(id, [{ ...el, x: 2 }]);
    };
    await a.sync();
    expect(await a.content(id)).toEqual([{ ...el, x: 2 }]);
    await a.sync();
    await b.sync();
    expect(await b.content(id)).toEqual([{ ...el, x: 2 }]);
  });

  it('recovers when the connection drops after the server stored a change', async () => {
    const { a, b } = await twoDevices();
    const el = rect(0, 0, 1, 1);
    const { id } = await a.repo.createBoard({ name: 'X', elements: [el] });
    for (const lost of ['/api/boards', `/api/boards/${id}/changes`]) {
      a.net.beforeAnswer = (path) => {
        if (path !== lost) return;
        a.net.beforeAnswer = null;
        throw new TypeError('connection reset');
      };
      expect(await a.sync()).toBe('offline');
    }
    expect(await a.sync()).toBe('idle');
    await b.sync();
    expect(await b.repo.listBoards()).toHaveLength(1);
    expect(await b.content(id)).toEqual([el]);
  });

  it('uploads large boards in parts', async () => {
    const { a, b } = await twoDevices();
    const points = Array.from({ length: 3000 }, (_, i) => i + 0.123456);
    const els: InkElement[] = Array.from({ length: 300 }, () => ({
      ...newElement(1), type: 'stroke', x: 0, y: 0, w: 1, h: 1, brush: 'fountain', color: 'auto', size: 4, smoothing: 0.5, sensitivity: 0.5, taperStart: true, taperEnd: true, points,
    }));
    const { id } = await a.repo.createBoard({ name: 'Big', elements: els });
    expect(await a.sync()).toBe('idle');
    expect(a.net.requests.filter((r) => r.endsWith('/changes')).length).toBeGreaterThan(3);
    await b.sync();
    expect(await b.content(id)).toEqual(sorted(els));
  });

  it('pictures are uploaded once and downloaded when needed', async () => {
    const { p, a, b } = await twoDevices();
    const png = new Blob([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))], { type: 'image/png' });
    const assetId = await a.repo.putAsset(png);
    const image: ImageElement = { ...newElement(1), type: 'image', assetId, name: 'p', flipX: false, flipY: false, x: 0, y: 0, w: 1, h: 1 };
    const { id } = await a.repo.createBoard({ name: 'Pic', elements: [image] });
    await a.sync();
    await a.save(id, [{ ...image, x: 5 }]);
    await a.sync();
    expect(a.net.requests.filter((r) => r.startsWith('PUT') && r.includes('/assets/'))).toHaveLength(1);
    await b.sync();
    expect((await b.repo.getAsset(assetId, id))?.size).toBe(png.size);
    // A copy is a new board, so it uploads the picture again.
    const copy = await b.repo.duplicateBoard(id);
    await b.sync();
    const third = browser();
    await third.api.signIn({ email: p.user.email, password: PASSWORD });
    const c = device(third);
    await c.sync();
    expect((await c.repo.getAsset(assetId, copy.id))?.size).toBe(png.size);
  });
});

describe('shared boards', () => {
  it('people merge each other’s work; viewers cannot change anything', async () => {
    const [p, q, r] = [await person('Olga'), await person(), await person()];
    const [owner, editor, viewer] = [device(p), device(q), device(r)];
    const el = rect(0, 0, 1, 1);
    const { id } = await owner.repo.createBoard({ name: 'Team', elements: [el] });
    await owner.sync();
    await p.api.invite(id, q.user.email, 'editor');
    await p.api.invite(id, r.user.email, 'viewer');
    await editor.sync();
    await viewer.sync();
    expect(await viewer.repo.getBoard(id)).toMatchObject({ role: 'viewer', ownerName: 'Olga' });
    const added = rect(9, 9, 1, 1);
    await editor.save(id, [added]);
    await viewer.save(id, [rect(1, 1, 1, 1)], [el.id], 'Hacked');
    for (const d of [editor, viewer, owner, viewer]) expect(await d.sync()).toBe('idle');
    for (const d of [owner, viewer]) expect(await d.content(id)).toEqual(sorted([el, added]));
    // Filing a shared board is personal.
    await viewer.repo.updateBoard(id, { favorite: true });
    await viewer.sync();
    await owner.sync();
    expect((await owner.repo.getBoard(id))?.favorite).toBe(false);
  });

  it('losing access removes the board but keeps unsent work as an own board', async () => {
    const [p, q] = [await person(), await person()];
    const [owner, editor] = [device(p), device(q)];
    const { id } = await owner.repo.createBoard({ name: 'Team', elements: [rect(0, 0, 1, 1)] });
    await owner.sync();
    await p.api.invite(id, q.user.email, 'editor');
    await editor.sync();
    editor.net.online = false;
    await editor.save(id, [rect(5, 5, 1, 1)]);
    await p.api.removeMember(id, q.user.id);
    editor.net.online = true;
    await editor.sync();
    expect(editor.rescued).toEqual(['Team (recovered)']);
    const [kept, ...rest] = await editor.repo.listBoards();
    expect(rest).toEqual([]);
    expect(kept).toMatchObject({ name: 'Team (recovered)', role: 'owner', ownerName: null });
    expect(await editor.content(kept.id)).toHaveLength(2);
    expect(await owner.content(id)).toHaveLength(1);
    expect((await q.api.workspace()).boards.map((b) => b.name)).toEqual(['Team (recovered)']);
  });

  it('leaving a board leaves it for the others', async () => {
    const [p, q] = [await person(), await person()];
    const [owner, guest] = [device(p), device(q)];
    const { id } = await owner.repo.createBoard({ name: 'Team' });
    await owner.sync();
    await p.api.invite(id, q.user.email, 'editor');
    await guest.sync();
    await guest.repo.purgeBoards([id]);
    await guest.sync();
    expect(await guest.repo.listBoards()).toEqual([]);
    expect((await p.api.workspace()).boards).toHaveLength(1);
  });

  it('restoring a version reaches other devices', async () => {
    const { p, a, b } = await twoDevices();
    const el = rect(0, 0, 1, 1);
    const { id } = await a.repo.createBoard({ name: 'X', elements: [el] });
    await a.sync();
    await p.api.saveVersion(id, 'v1');
    await a.save(id, [rect(3, 3, 1, 1)], [el.id]);
    await a.sync();
    await b.sync();
    const [version] = (await p.api.versions(id)).filter((v) => v.name === 'v1');
    await p.api.restoreVersion(id, version.id);
    for (const d of [a, b]) {
      await d.sync();
      expect(await d.content(id)).toEqual([el]);
    }
  });
});

it('an expired session keeps the work and says so', async () => {
  const p = await person();
  const a = device(p);
  await a.repo.createBoard({ name: 'X', elements: [rect(0, 0, 1, 1)] });
  a.net.cookie = '';
  expect(await a.sync()).toBe('signed-out');
  expect(a.engine.status.pending).toBe(true);
  await p.api.signIn({ email: p.user.email, password: PASSWORD });
  expect(await a.sync()).toBe('idle');
  expect((await p.api.workspace()).boards).toHaveLength(1);
});
